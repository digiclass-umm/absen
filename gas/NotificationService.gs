/** Tenant-scoped in-app notification inbox. */
function createUserNotification_(tenantId,userId,type,title,message,entityType,entityId) {
  if(!tenantId||!userId||!type||!title)throw new Error("NOTIFICATION_INVALID");
  const sheet=getRequiredSheet_(getClassDatabaseForTenant_(tenantId),"Notifications");
  const typeKey=String(type).slice(0,60),entityTypeKey=String(entityType||"").slice(0,40),entityIdKey=String(entityId||"").slice(0,100);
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
}
function createOfferingNotifications_(tenantId,offeringId,type,title,message,entityType,entityId) {
  const db=getClassDatabaseForTenant_(tenantId);
  const offering=repositoryFindOne_(getRequiredSheet_(db,"CourseOfferings"),"offering_id",offeringId);
  if(!offering)return {created:0};
  const memberships=repositoryList_(getRequiredSheet_(db,"Memberships"),{tenant_id:tenantId,membership_status:"active"},5000);
  const membershipByUser={};memberships.forEach(function(m){membershipByUser[String(m.user_id)]=m;});
  const students=repositoryList_(getRequiredSheet_(db,"Students"),{enrollment_status:"active"},5000);
  let created=0;
  students.forEach(function(student){
    const membership=membershipByUser[String(student.user_id)];
    if(!membership||String(student.membership_id)!==String(membership.membership_id))return;
    if(offering.class_group_id&&String(student.class_group_id)!==String(offering.class_group_id))return;
    createUserNotification_(tenantId,student.user_id,type,title,message,entityType,entityId);created++;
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
