/** Server-authoritative attendance session and geofence validation. */
function openAttendanceSession_(tenantId,sessionId,actor,openMinutes) {
  requireActorPermission_(actor,"attendance.session.open","class",tenantId);
  const db=getClassDatabaseForTenant_(tenantId), sheet=getRequiredSheet_(db,"ClassSessions");
  const session=repositoryFindOne_(sheet,"session_id",sessionId); if(!session) throw new Error("SESSION_NOT_FOUND");
  assertLecturerAssignedToSession_(db,session,actor.userId);
  if(session.session_status!=="scheduled"&&session.session_status!=="planned") throw new Error("SESSION_NOT_OPENABLE");
  const now=new Date(), close=new Date(now.getTime()+Math.max(5,Math.min(Number(openMinutes)||120,360))*60000);
  repositoryWithLock_(function(){repositoryUpdateByKey_(sheet,"session_id",sessionId,{session_status:"open",actual_start_at:now.toISOString(),attendance_open_at:now.toISOString(),attendance_close_at:close.toISOString(),opened_by:actor.userId,updated_at:now.toISOString()});});
  writeTenantAudit_(db,actor.userId,"ATTENDANCE_SESSION_OPEN","session",sessionId,"success"); return {success:true,closesAt:close.toISOString()};
}
function submitGeofenceAttendance_(tenantId,sessionId,actor,position,challengeToken) {
  if(!actor||!actor.userId) throw new Error("AUTH_REQUIRED");
  const db=getClassDatabaseForTenant_(tenantId), sessions=getRequiredSheet_(db,"ClassSessions"), session=repositoryFindOne_(sessions,"session_id",sessionId);
  if(!session||session.session_status!=="open"||Date.parse(session.attendance_close_at)<=Date.now()) throw new Error("ATTENDANCE_CLOSED");
  const membership=repositoryList_(getRequiredSheet_(db,"Memberships"),{tenant_id:tenantId,user_id:actor.userId,membership_status:"active"},10)[0]; if(!membership) throw new Error("ACTIVE_MEMBERSHIP_REQUIRED");
  const student=repositoryFindOne_(getRequiredSheet_(db,"Students"),"user_id",actor.userId); if(!student||student.membership_id!==membership.membership_id||student.enrollment_status!=="active") throw new Error("STUDENT_RECORD_REQUIRED");
  const offering=repositoryFindOne_(getRequiredSheet_(db,"CourseOfferings"),"offering_id",session.offering_id);
  if(!offering||(offering.class_group_id&&student.class_group_id!==offering.class_group_id)) throw new Error("STUDENT_NOT_ELIGIBLE_FOR_SESSION");
  const room=repositoryFindOne_(getRequiredSheet_(db,"Rooms"),"room_id",session.room_id); if(!room||room.room_status!=="active") throw new Error("ROOM_UNAVAILABLE");
  const lat=Number(position&&position.latitude),lon=Number(position&&position.longitude),accuracy=Number(position&&position.accuracy);
  if(!isFinite(lat)||!isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180||!isFinite(accuracy)||accuracy<0||accuracy>Number(room.location_accuracy_limit_m||100)) throw new Error("LOCATION_UNRELIABLE");
  const distance=haversineMeters_(lat,lon,Number(room.latitude),Number(room.longitude)),radius=Number(room.geofence_radius_m||50);
  if(distance>radius) throw new Error("OUTSIDE_GEOFENCE");
  const now=new Date().toISOString();
  const record={attendance_id:Utilities.getUuid(),session_id:sessionId,student_user_id:actor.userId,student_record_id:student.student_record_id,membership_id:membership.membership_id,attendance_status:"present",submitted_at:now,validated_at:now,validation_method:"GPS_GEOFENCE_CHALLENGE",challenge_id:"",latitude:"",longitude:"",location_accuracy_m:accuracy,distance_from_room_m:Math.round(distance*10)/10,location_validation:"passed",device_time_at_submission:String(position.deviceTime||""),server_decision_code:"ACCEPTED",correction_reason:"",corrected_by:"",corrected_at:"",created_at:now,updated_at:now};
  repositoryWithLock_(function(){
    const challenge=verifyAttendanceChallenge_(db,sessionId,challengeToken,actor.userId);
    const duplicate=repositoryList_(getRequiredSheet_(db,"AttendanceRecords"),{session_id:sessionId,student_user_id:actor.userId},1);
    if(duplicate.length) throw new Error("ATTENDANCE_ALREADY_SUBMITTED");
    record.challenge_id=challenge.challenge_id;
    repositoryAppend_(getRequiredSheet_(db,"AttendanceRecords"),record);
    consumeAttendanceChallenge_(db,challenge);
  });
  writeTenantAudit_(db,actor.userId,"ATTENDANCE_SUBMITTED","attendance",record.attendance_id,"success");
  return {success:true,status:"present",submittedAt:now};
}
function issueAttendanceChallenge_(tenantId,sessionId,actor) {
  requireActorPermission_(actor,"attendance.submit","class",tenantId); const db=getClassDatabaseForTenant_(tenantId);
  const session=repositoryFindOne_(getRequiredSheet_(db,"ClassSessions"),"session_id",sessionId);
  if(!session||session.session_status!=="open"||Date.parse(session.attendance_close_at)<=Date.now()) throw new Error("ATTENDANCE_CLOSED");
  const membership=repositoryList_(getRequiredSheet_(db,"Memberships"),{tenant_id:tenantId,user_id:actor.userId,membership_status:"active"},1)[0];
  const student=repositoryFindOne_(getRequiredSheet_(db,"Students"),"user_id",actor.userId);
  if(!membership||!student||student.membership_id!==membership.membership_id||student.enrollment_status!=="active") throw new Error("ACTIVE_MEMBERSHIP_REQUIRED");
  const token=[Utilities.getUuid(),Utilities.getUuid()].join("").replace(/-/g,""), now=new Date(), hash=hashSessionToken_(token);
  const row={challenge_id:Utilities.getUuid(),session_id:sessionId,student_user_id:actor.userId,challenge_hash:hash,challenge_status:"active",issued_at:now.toISOString(),expires_at:new Date(now.getTime()+90000).toISOString(),max_uses:1,use_count:0,issued_by:actor.userId,created_at:now.toISOString()};
  repositoryWithLock_(function(){repositoryAppend_(getRequiredSheet_(db,"AttendanceChallenges"),row);}); return {challengeToken:token,expiresAt:row.expires_at};
}
function verifyAttendanceChallenge_(db,sessionId,token,userId) {
  if(typeof token!=="string"||!token) throw new Error("CHALLENGE_REQUIRED");
  const rows=repositoryList_(getRequiredSheet_(db,"AttendanceChallenges"),{session_id:sessionId,student_user_id:userId,challenge_status:"active"},100);
  const hash=hashSessionToken_(token), found=rows.filter(function(x){return x.challenge_hash===hash;});
  if(found.length!==1||Date.parse(found[0].expires_at)<=Date.now()||Number(found[0].use_count)>=Number(found[0].max_uses)) throw new Error("CHALLENGE_INVALID"); return found[0];
}
function consumeAttendanceChallenge_(db,challenge) { repositoryUpdateByKey_(getRequiredSheet_(db,"AttendanceChallenges"),"challenge_id",challenge.challenge_id,{use_count:Number(challenge.use_count)+1,challenge_status:Number(challenge.use_count)+1>=Number(challenge.max_uses)?"consumed":"active"}); }
function haversineMeters_(lat1,lon1,lat2,lon2) { const r=6371000,p=Math.PI/180,dLat=(lat2-lat1)*p,dLon=(lon2-lon1)*p,a=Math.sin(dLat/2)**2+Math.cos(lat1*p)*Math.cos(lat2*p)*Math.sin(dLon/2)**2; return 2*r*Math.atan2(Math.sqrt(a),Math.sqrt(1-a)); }
/** Lecturers may operate only sessions belonging to an active assigned offering. */
function assertLecturerAssignedToSession_(db,session,userId) {
  const assignments=repositoryList_(getRequiredSheet_(db,"TeachingAssignments"),{offering_id:session.offering_id,lecturer_user_id:userId,assignment_status:"active"},10);
  if(!assignments.length) throw new Error("TEACHING_ASSIGNMENT_REQUIRED");
}
