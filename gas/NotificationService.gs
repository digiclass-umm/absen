/** Tenant-scoped in-app notification inbox. */
function createUserNotification_(tenantId,userId,type,title,message,entityType,entityId) {
  if(!tenantId||!userId||!type||!title)throw new Error("NOTIFICATION_INVALID");
  const db=getClassDatabaseForTenant_(tenantId);
  const sheet=db.getSheetByName("Notifications");
  // Existing tenants may not have run the explicit 1.4.0 migration yet.
  // Notifications are best-effort and must never block attendance or publication.
  if(!sheet)return false;
  const typeKey=String(type).slice(0,60),entityTypeKey=String(entityType||"").slice(0,40),entityIdKey=String(entityId||"").slice(0,100);
  try {
    return repositoryWithLock_(function(){
      const existing=repositoryList_(sheet,{user_id:String(userId),notification_type:typeKey,entity_type:entityTypeKey,entity_id:entityIdKey},1);
      if(existing.length)return false;
      repositoryAppend_(sheet,{
        notification_id:Utilities.getUuid(),user_id:String(userId),notification_type:typeKey,
        title:String(title).trim().slice(0,120),message:String(message||"").trim().slice(0,500),
        entity_type:entityTypeKey,entity_id:entityIdKey,created_at:new Date().toISOString(),read_at:"",expires_at:""
      });
      return true;
    });
  } catch(notificationError) {
    return false;
  }
}
function createOfferingNotifications_(tenantId,offeringId,type,title,message,entityType,entityId) {
  const db=getClassDatabaseForTenant_(tenantId);
  const offering=repositoryFindOne_(getRequiredSheet_(db,"CourseOfferings"),"offering_id",offeringId);
  if(!offering)return {created:0};
  const memberships=repositoryList_(getRequiredSheet_(db,"Memberships"),{tenant_id:tenantId,membership_status:"active"},5000);
  const membershipByUser={};memberships.forEach(function(m){membershipByUser[String(m.user_id)]=m;});
  const students=repositoryList_(getRequiredSheet_(db,"Students"),{enrollment_status:"active"},5000);
  const users=mainRepositoryList_("Users",{});
  const activeUsers={};users.forEach(function(user){if(user.account_status==="active")activeUsers[String(user.user_id)]=true;});
  let created=0;
  students.forEach(function(student){
    const membership=membershipByUser[String(student.user_id)];
    if(!membership||String(student.membership_id)!==String(membership.membership_id)||!activeUsers[String(student.user_id)])return;
    if(offering.class_group_id&&String(student.class_group_id)!==String(offering.class_group_id))return;
    if(createUserNotification_(tenantId,student.user_id,type,title,message,entityType,entityId))created++;
  });
  return {created:created};
}

/** Notify the assigned lecturer(s) when a student attendance is accepted. */
function notifyAttendanceSubmitted_(tenantId,session,attendance) {
  if(!session||!attendance)return {created:0};
  const db=getClassDatabaseForTenant_(tenantId),now=Date.now();
  const assignments=repositoryList_(getRequiredSheet_(db,"TeachingAssignments"),{
    offering_id:session.offering_id,assignment_status:"active"
  },3000);
  const users=mainRepositoryList_("Users",{}),userById={};
  users.forEach(function(user){userById[String(user.user_id)]=user;});
  let created=0;
  assignments.forEach(function(assignment){
    if((assignment.valid_from&&Date.parse(assignment.valid_from)>now)||(assignment.valid_until&&Date.parse(assignment.valid_until)<now))return;
    const user=userById[String(assignment.lecturer_user_id)];
    if(!user||user.account_status!=="active")return;
    if(createUserNotification_(tenantId,user.user_id,"attendance_submitted","Presensi mahasiswa masuk",
      "Seorang mahasiswa telah berhasil melakukan presensi pada sesi kelas Anda.",
      "attendance",attendance.attendance_id))created++;
  });
  return {created:created};
}

/** Notify eligible students when the lecturer opens a session for attendance. */
function notifyAttendanceSessionOpened_(tenantId,session) {
  if(!session||!session.offering_id)return {created:0};
  return createOfferingNotifications_(tenantId,session.offering_id,"attendance_opened",
    "Presensi dibuka","Presensi untuk sesi kelas telah dibuka. Silakan lakukan presensi sesuai petunjuk.",
    "class_session",session.session_id);
}

/** Notify the selected audience when an academic announcement is first published. */
function notifyAnnouncementPublication_(tenantId,announcement) {
  if(!announcement)return {created:0};
  const recipients=getAcademicEventReminderRecipients_(tenantId,announcement);
  let created=0;
  recipients.forEach(function(user){
    if(!user||user.account_status!=="active")return;
    const title=String(announcement.title||"Pengumuman akademik");
    const body=String(announcement.body||"").replace(/\\s+/g," ").trim().slice(0,240);
    const message=body?title+": "+body:title+" telah diterbitkan.";
    if(createUserNotification_(tenantId,user.user_id,"announcement_published",
      "Pengumuman akademik baru",message,"announcement",announcement.announcement_id))created++;
  });
  return {created:created};
}
function listMyNotifications_(tenantId,actor) {
  requireTenantActorPermission_(actor,"notification.read",tenantId);
  return classRepositoryList_(tenantId,"Notifications",{user_id:actor.userId},500)
    .filter(function(x){return !x.expires_at||Date.parse(x.expires_at)>Date.now();})
    .sort(function(a,b){return (Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0);})
    .map(function(x){return {id:x.notification_id,type:x.notification_type,title:x.title,message:x.message,
      entityType:x.entity_type,entityId:x.entity_id,createdAt:x.created_at,readAt:x.read_at||""};});
}
function markMyNotificationRead_(tenantId,notificationId,actor) {
  requireTenantActorPermission_(actor,"notification.read",tenantId);
  const row=classRepositoryFind_(tenantId,"Notifications","notification_id",notificationId);
  if(!row||String(row.user_id)!==String(actor.userId))throw new Error("NOTIFICATION_NOT_AVAILABLE");
  if(!row.read_at)classRepositoryUpdate_(tenantId,"Notifications","notification_id",notificationId,{read_at:new Date().toISOString()});
  return {success:true};
}

/** Mark every unread notification belonging to the authenticated user in this tenant. */
function markAllMyNotificationsRead_(tenantId,actor) {
  requireTenantActorPermission_(actor,"notification.read",tenantId);
  const sheet=getRequiredSheet_(getClassDatabaseForTenant_(tenantId),"Notifications");
  const now=new Date().toISOString();
  let updated=0;
  repositoryWithLock_(function(){
    repositoryList_(sheet,{user_id:String(actor.userId)},1000).forEach(function(row){
      if(row.read_at)return;
      repositoryUpdateByKey_(sheet,"notification_id",row.notification_id,{read_at:now});
      updated++;
    });
  });
  return {success:true,updated:updated};
}


/** Notify active tenant users when an academic event or holiday is first published. */
function notifyAcademicPublication_(tenantId,record,recordType) {
  const isEvent=recordType==="event";
  const title=isEvent?String(record.title||"Agenda akademik"):"Hari libur akademik";
  const entityId=String(isEvent?record.event_id:record.holiday_id);
  const recipients=getAcademicEventReminderRecipients_(tenantId,isEvent?record:{target_type:"tenant",target_id:"ALL"});
  let created=0;
  recipients.forEach(function(user){
    if(!user||user.account_status!=="active")return;
    const startDate=String(record.start_date||"").slice(0,10);
    const message=(isEvent?"Agenda akademik baru: ":"Hari libur akademik: ")+title+
      (startDate?" · Mulai "+startDate:"")+". Silakan buka kalender akademik untuk detail.";
    if(createUserNotification_(tenantId,user.user_id,
      isEvent?"academic_event_published":"academic_holiday_published",
      isEvent?"Agenda akademik diterbitkan":"Hari libur diumumkan",
      message,isEvent?"academic_event":"academic_holiday",entityId))created++;
  });
  return {created:created};
}
