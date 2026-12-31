const ALLOWED_ORIGINS = new Set([
  "https://novextech77-debug.github.io",
  "https://novex-stream.pages.dev",
  "https://novex-stream-2.pages.dev",
  "https://novexstream.download",
  "https://www.novexstream.download",
  "https://7c40c493.novex-stream-2.pages.dev",
  "http://localhost:5173",
  "http://localhost:3000"
]);
function originAllowed(origin) { return ALLOWED_ORIGINS.has(origin) || /^https:\/\/[a-z0-9-]+\.novex-stream-2\.pages\.dev$/.test(origin); }
const MAX_UPLOAD_BYTES = 1 * 1024 * 1024 * 1024;
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers }
});
const isUuid = value => typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const b64 = value => btoa(String.fromCharCode(...new TextEncoder().encode(String(value))));
function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Authorization,Content-Type,Tus-Resumable,Upload-Length,Upload-Metadata,Upload-Offset",
    "Access-Control-Expose-Headers": "Location,Upload-Offset,Tus-Resumable,stream-media-id",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
function cors(response, origin) {
  if (!origin || !originAllowed(origin)) return response;
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(corsHeaders(origin))) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
async function readJson(request, maxBytes = 12000) {
  const declared = Number(request.headers.get("Content-Length") || 0);
  if (declared > maxBytes) return { error: "Request too large", status: 413 };
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > maxBytes) return { error: "Request too large", status: 413 };
  try { return { body: JSON.parse(raw) }; }
  catch { return { error: "Invalid JSON body", status: 400 }; }
}
async function sb(env, path, options = {}, token) {
  const headers = new Headers(options.headers || {});
  headers.set("apikey", env.SUPABASE_PUBLISHABLE_KEY);
  if (token) headers.set("Authorization", "Bearer " + token);
  if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(env.SUPABASE_URL + path, { ...options, headers });
}
async function serviceSb(env, path, options = {}) {
  if (!env.SUPABASE_SECRET_KEY) return null;
  const headers = new Headers(options.headers || {});
  headers.set("apikey", env.SUPABASE_SECRET_KEY);
  if (env.SUPABASE_SECRET_KEY.startsWith("sb_secret_")) headers.delete("Authorization");
  else headers.set("Authorization", "Bearer " + env.SUPABASE_SECRET_KEY);
  if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(env.SUPABASE_URL + path, { ...options, headers });
}
async function session(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7);
  if (!token || token.length > 8192) return null;
  const response = await sb(env, "/auth/v1/user", { method: "GET" }, token);
  if (!response.ok) return null;
  const user = await response.json();
  return user && isUuid(user.id) ? { user, token } : null;
}
async function contentTeamAccess(env, user, token) {
  const profileRes = await sb(env, "/rest/v1/profiles?select=role&id=eq." + user.id, {}, token);
  if (!profileRes.ok) return false;
  const profiles = await profileRes.json();
  if (profiles?.[0]?.role === "admin") return true;
  const teamRes = await sb(env, "/rest/v1/novex_team_members?select=role,is_active&user_id=eq." +
    user.id + "&is_active=eq.true", {}, token);
  if (!teamRes.ok) return false;
  const rows = await teamRes.json();
  return rows.some(row => ["content_manager", "admin", "super_admin"].includes(row.role) && row.is_active === true);
}
async function requireContentTeam(request, env) {
  const auth = await session(request, env);
  if (!auth) return { error: json({ error: "Authentication required" }, 401) };
  if (!await contentTeamAccess(env, auth.user, auth.token)) {
    return { error: json({ error: "Active content-manager or administrator access required" }, 403) };
  }
  return { auth };
}
async function activeDistributionPermission(env, titleId, countryCode, requireDownload = false) {
  const query = new URLSearchParams({
    select: "territory_codes,starts_at,ends_at,streaming_allowed,download_allowed",
    title_id: "eq." + titleId,
    status: "eq.verified"
  });
  const response = await serviceSb(env, "/rest/v1/content_licenses?" + query.toString());
  if (!response?.ok) return { ok: false, allowed: false };
  const rows = await response.json();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lusaka" }).format(new Date());
  const country = String(countryCode || "").toUpperCase();
  const allowed = rows.some(row => {
    if (!row.streaming_allowed || (requireDownload && !row.download_allowed)) return false;
    if (row.starts_at && row.starts_at > today) return false;
    if (row.ends_at && row.ends_at < today) return false;
    const territories = Array.isArray(row.territory_codes) ? row.territory_codes.map(x => String(x).toUpperCase()) : [];
    return territories.includes("WORLD") || (country && territories.includes(country));
  });
  return { ok: true, allowed };
}
async function hasCreatorDistributionDeclaration(env, titleId, token) {
  const q = new URLSearchParams({
    select: "id,status,streaming_allowed,territory_codes,starts_at,ends_at",
    title_id: "eq." + titleId,
    status: "eq.verified",
    streaming_allowed: "eq.true"
  });
  const response = await sb(env, "/rest/v1/content_licenses?" + q.toString(), {}, token);
  if (!response.ok) return false;
  const rows = await response.json();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lusaka" }).format(new Date());
  return rows.some(row =>
    Array.isArray(row.territory_codes) &&
    (!row.starts_at || row.starts_at <= today) &&
    (!row.ends_at || row.ends_at >= today)
  );
}
async function titleForUpload(env, titleId, token) {
  const response = await sb(env, "/rest/v1/titles?select=id,title,status,content_type&id=eq." + titleId, {}, token);
  if (!response.ok) return null;
  const rows = await response.json();
  return rows[0] || null;
}
async function updateRow(env, table, id, values, token) {
  const response = await sb(env, "/rest/v1/" + table + "?id=eq." + id, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify(values)
  }, token);
  return response.ok;
}

const R2_PART_SIZE=100*1024*1024;
const LEGACY_R2_PART_SIZE=50*1024*1024;
function b64url(bytes){let s="";for(const b of bytes)s+=String.fromCharCode(b);return btoa(s).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_")}
function unb64url(s){s=String(s||"").replace(/-/g,"+").replace(/_/g,"/");const b=atob(s+"=".repeat((4-s.length%4)%4));return Uint8Array.from(b,c=>c.charCodeAt(0))}
async function signingKey(env){if(!env.MEDIA_SIGNING_SECRET||env.MEDIA_SIGNING_SECRET.length<32)throw Error("Media signing secret missing");return crypto.subtle.importKey("raw",new TextEncoder().encode(env.MEDIA_SIGNING_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"])}
async function signMedia(env,claims){const p=b64url(new TextEncoder().encode(JSON.stringify(claims)));const s=await crypto.subtle.sign("HMAC",await signingKey(env),new TextEncoder().encode(p));return p+"."+b64url(new Uint8Array(s))}
async function verifyMedia(env,token){try{const [p,s,x]=String(token||"").split(".");if(!p||!s||x)return null;const ok=await crypto.subtle.verify("HMAC",await signingKey(env),unb64url(s),new TextEncoder().encode(p));if(!ok)return null;const v=JSON.parse(new TextDecoder().decode(unb64url(p)));return Number.isInteger(v.exp)&&v.exp>Math.floor(Date.now()/1000)?v:null}catch{return null}}
async function ownedR2Job(env,auth,id){const jr=await sb(env,"/rest/v1/novex_upload_jobs?select=id,status,video_asset_id,requested_by,provider_upload_id&id=eq."+id+"&requested_by=eq."+auth.user.id,{},auth.token);if(!jr.ok)return{error:json({error:"Unable to load upload job."},502)};const job=(await jr.json())[0];if(!job?.video_asset_id)return{error:json({error:"Upload job not found."},404)};const ar=await sb(env,"/rest/v1/video_assets?select=id,title_id,episode_id,asset_kind,provider,provider_object_key,file_size_bytes,mime_type,upload_part_size_bytes&id=eq."+job.video_asset_id,{},auth.token);if(!ar.ok)return{error:json({error:"Unable to load video asset."},502)};const asset=(await ar.json())[0];if(!asset||asset.provider!=="cloudflare_r2")return{error:json({error:"This is not an R2 upload."},409)};return{job,asset}}
async function provisionR2(request,env,auth,id){if(env.R2_UPLOADS_ENABLED!=="true"||!env.NOVEX_MEDIA||!env.MEDIA_SIGNING_SECRET)return json({error:"R2 uploads are not enabled yet."},503);const p=await readJson(request);if(p.error)return json({error:p.error},p.status);const size=Number(p.body?.file_size_bytes),mime=String(p.body?.mime_type||"").toLowerCase(),name=String(p.body?.file_name||"");if(!Number.isSafeInteger(size)||size<1||size>MAX_UPLOAD_BYTES)return json({error:"Video must be between 1 byte and 1 GB."},413);if(mime!=="video/mp4"||!/[.]mp4$/i.test(name))return json({error:"R2 direct playback currently accepts MP4 files only."},415);const x=await ownedR2Job(env,auth,id);if(x.error)return x.error;const{job,asset}=x;if(job.status!=="requested"||asset.provider_object_key)return json({error:"Upload job already initialized."},409);if(!await hasCreatorDistributionDeclaration(env,asset.title_id,auth.token))return json({error:"An active verified distribution declaration is required."},409);const key="videos/"+asset.title_id+"/"+asset.id+"/"+crypto.randomUUID()+".mp4";let m;try{m=await env.NOVEX_MEDIA.createMultipartUpload(key,{httpMetadata:{contentType:mime,cacheControl:"private, no-store"},customMetadata:{title_id:asset.title_id,video_asset_id:asset.id,uploaded_by:auth.user.id}})}catch(e){console.error(JSON.stringify({event:"r2_multipart_create_failed",error:e?.message||"unknown"}));return json({error:"R2 could not initialize the upload."},502)}const a=await updateRow(env,"video_assets",asset.id,{provider_object_key:key,file_size_bytes:size,mime_type:mime,upload_part_size_bytes:R2_PART_SIZE,processing_status:"uploading",is_primary:false},auth.token);const j=await updateRow(env,"novex_upload_jobs",job.id,{provider_upload_id:m.uploadId,status:"uploading",error_message:null},auth.token);if(!a||!j){await m.abort().catch(()=>{});return json({error:"R2 upload was created but its database record could not be saved."},502)}return json({upload_id:m.uploadId,object_key:key,part_size_bytes:R2_PART_SIZE},201)}
async function cancelR2Upload(env,auth,id){
 const x=await ownedR2Job(env,auth,id);if(x.error)return x.error;const{job,asset}=x;
 if(job.status==="uploading"&&job.provider_upload_id&&asset.provider_object_key){try{await env.NOVEX_MEDIA.resumeMultipartUpload(asset.provider_object_key,job.provider_upload_id).abort()}catch(e){console.error(JSON.stringify({event:"r2_cancel_abort_failed",job_id:id,error:e?.message||"unknown"}));return json({error:"R2 could not confirm that the incomplete upload was aborted. The upload record was kept."},502)}}
 if(asset.provider_object_key){try{await env.NOVEX_MEDIA.delete(asset.provider_object_key)}catch(e){console.error(JSON.stringify({event:"r2_cancel_object_delete_failed",job_id:id,error:e?.message||"unknown"}));return json({error:"Multipart upload was aborted, but temporary object cleanup could not be confirmed."},502)}}
 const jr=await sb(env,"/rest/v1/novex_upload_jobs?id=eq."+job.id,{method:"DELETE",headers:{Prefer:"return=minimal"}},auth.token);if(!jr.ok)return json({error:"R2 upload was aborted, but its Novex job record could not be removed."},502);
 const ar=await sb(env,"/rest/v1/video_assets?id=eq."+asset.id,{method:"DELETE",headers:{Prefer:"return=minimal"}},auth.token);if(!ar.ok)return json({error:"R2 upload was aborted, but its empty asset record could not be removed."},502);
 return json({cancelled:true,aborted_multipart:job.status==="uploading"&&Boolean(job.provider_upload_id),deleted_object:Boolean(asset.provider_object_key)});
}
async function putR2Part(request,env,auth,id){const x=await ownedR2Job(env,auth,id);if(x.error)return x.error;const{job,asset}=x;if(!env.NOVEX_MEDIA||job.status!=="uploading"||!job.provider_upload_id||!asset.provider_object_key||!asset.file_size_bytes)return json({error:"R2 upload is not active."},409);const partSize=Number(asset.upload_part_size_bytes||LEGACY_R2_PART_SIZE),n=Number(new URL(request.url).searchParams.get("part_number")),len=Number(request.headers.get("Content-Length")||0),count=Math.ceil(asset.file_size_bytes/partSize),expected=Math.min(partSize,asset.file_size_bytes-(n-1)*partSize);if(!Number.isInteger(n)||n<1||n>count||len!==expected||!request.body)return json({error:"Invalid upload part number or size."},400);try{const up=env.NOVEX_MEDIA.resumeMultipartUpload(asset.provider_object_key,job.provider_upload_id);const part=await up.uploadPart(n,request.body);return json({partNumber:part.partNumber,etag:part.etag})}catch(e){console.error(JSON.stringify({event:"r2_upload_part_failed",job_id:id,part:n,error:e?.message||"unknown"}));return json({error:"R2 could not store this part. Retry it."},502)}}
async function startR2AdaptiveEncode(request,env,auth,job,asset){
 if(!env.CLOUDFLARE_STREAM_API_TOKEN||!env.CLOUDFLARE_ACCOUNT_ID||!env.MEDIA_SIGNING_SECRET)return null;
 try{
  const exp=Math.floor(Date.now()/1000)+14400;
  const token=await signMedia(env,{asset_id:asset.id,key:asset.provider_object_key,user_id:auth.user.id,title_id:asset.title_id,episode_id:asset.episode_id||null,purpose:"stream",exp});
  const input=new URL("/v1/media/"+asset.id+"?token="+encodeURIComponent(token),new URL(request.url).origin).toString();
  const title=await titleForUpload(env,asset.title_id,auth.token);
  const response=await fetch("https://api.cloudflare.com/client/v4/accounts/"+encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID)+"/stream/copy",{method:"POST",headers:{Authorization:"Bearer "+env.CLOUDFLARE_STREAM_API_TOKEN,"Content-Type":"application/json","Upload-Creator":auth.user.id},body:JSON.stringify({input,requireSignedURLs:true,allowedOrigins:["novexstream.download","www.novexstream.download"],name:"Novex - "+(title?.title||asset.title_id),meta:{novex_asset_id:asset.id,novex_title_id:asset.title_id,novex_episode_id:asset.episode_id||"",original_storage:"cloudflare_r2"}})});
  const payload=await response.json().catch(()=>({}));const uid=payload?.success?payload?.result?.uid:null;
  if(!response.ok||!uid){console.error(JSON.stringify({event:"r2_stream_copy_start_failed",asset_id:asset.id,status:response.status}));return null}
  const a=await updateRow(env,"video_assets",asset.id,{provider_video_id:uid,processing_status:"ready",is_primary:asset.asset_kind==="main"},auth.token);
  const j=await updateRow(env,"novex_upload_jobs",job.id,{provider_upload_id:uid,status:"processing",error_message:null},auth.token);
  if(!a||!j){await fetch("https://api.cloudflare.com/client/v4/accounts/"+env.CLOUDFLARE_ACCOUNT_ID+"/stream/"+uid,{method:"DELETE",headers:{Authorization:"Bearer "+env.CLOUDFLARE_STREAM_API_TOKEN}}).catch(()=>{});await updateRow(env,"video_assets",asset.id,{provider_video_id:null,processing_status:"ready",is_primary:asset.asset_kind==="main"},auth.token);await updateRow(env,"novex_upload_jobs",job.id,{provider_upload_id:null,status:"completed",error_message:"Adaptive encoding could not be linked; original MP4 remains available."},auth.token);return null}
  return uid;
 }catch(e){console.error(JSON.stringify({event:"r2_stream_copy_exception",asset_id:asset.id,error:e?.message||"unknown"}));return null}
}

async function completeR2(request,env,auth,id){const p=await readJson(request,250000);if(p.error)return json({error:p.error},p.status);const x=await ownedR2Job(env,auth,id);if(x.error)return x.error;const{job,asset}=x;if(!env.NOVEX_MEDIA||job.status!=="uploading"||!job.provider_upload_id||!asset.provider_object_key||!asset.file_size_bytes)return json({error:"R2 upload is not active."},409);const partSize=Number(asset.upload_part_size_bytes||LEGACY_R2_PART_SIZE),count=Math.ceil(asset.file_size_bytes/partSize),parts=p.body?.parts;if(!Array.isArray(parts)||parts.length!==count)return json({error:"Upload is incomplete. All parts are required."},400);const list=parts.map(v=>({partNumber:Number(v.partNumber),etag:String(v.etag||"")})).sort((a,b)=>a.partNumber-b.partNumber);if(list.some((v,i)=>v.partNumber!==i+1||!v.etag||v.etag.length>256))return json({error:"Multipart part receipts are invalid."},400);let obj;try{obj=await env.NOVEX_MEDIA.resumeMultipartUpload(asset.provider_object_key,job.provider_upload_id).complete(list)}catch(e){console.error(JSON.stringify({event:"r2_complete_failed",job_id:id,error:e?.message||"unknown"}));return json({error:"R2 could not finalize this upload. Retry completion."},502)}if(!obj||obj.size!==asset.file_size_bytes){await env.NOVEX_MEDIA.delete(asset.provider_object_key).catch(()=>{});await updateRow(env,"video_assets",asset.id,{processing_status:"error"},auth.token);await updateRow(env,"novex_upload_jobs",job.id,{status:"failed",error_message:"R2 object size mismatch."},auth.token);return json({error:"Completed video failed size verification."},502)}if(asset.asset_kind==="main"){const q=new URLSearchParams({title_id:"eq."+asset.title_id,asset_kind:"eq.main",id:"neq."+asset.id,episode_id:asset.episode_id?"eq."+asset.episode_id:"is.null"});const clear=await sb(env,"/rest/v1/video_assets?"+q,{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({is_primary:false})},auth.token);if(!clear.ok)return json({error:"Upload is stored, but primary asset switching failed."},502)}
const a=await updateRow(env,"video_assets",asset.id,{processing_status:"ready",is_primary:asset.asset_kind==="main",available_qualities:["original"],provider_video_id:null},auth.token);
const j=await updateRow(env,"novex_upload_jobs",job.id,{status:"completed",provider_upload_id:null,error_message:null},auth.token);
if(!a||!j)return json({error:"Video stored but database status could not be finalized."},502);
return json({job:{id:job.id,status:"completed"},video:{ready_to_stream:true,processing_state:"ready",file_size_bytes:obj.size,quality:"original",adaptive_streaming:false,encoding_fallback:false,original_fallback:false}})}
async function serveR2(request,env,id){
 if(!env.NOVEX_MEDIA||!env.MEDIA_SIGNING_SECRET)return new Response("Media service unavailable",{status:503});
 const claims=await verifyMedia(env,new URL(request.url).searchParams.get("token"));
 if(!claims||claims.asset_id!==id||!["stream","download"].includes(claims.purpose)||typeof claims.key!=="string"||!claims.key.startsWith("videos/"))return new Response("Forbidden",{status:403});
 const h=new Headers({"Content-Type":"video/mp4","Accept-Ranges":"bytes","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"});
 if(request.method==="HEAD"){
  if(claims.purpose!=="stream")return new Response("Method not allowed",{status:405});
  const meta=await env.NOVEX_MEDIA.head(claims.key);if(!meta)return new Response("Not found",{status:404});
  h.set("Content-Length",String(meta.size));h.set("Content-Range","bytes 0-"+Math.max(0,meta.size-1)+"/"+meta.size);
  if(meta.httpEtag)h.set("ETag",meta.httpEtag);if(meta.uploaded)h.set("Last-Modified",new Date(meta.uploaded).toUTCString());
  return new Response(null,{status:200,headers:h});
 }
 let obj;
 try{obj=await env.NOVEX_MEDIA.get(claims.key,{range:request.headers.has("If-Range")?undefined:request.headers})}
 catch(e){if(e instanceof Error&&e.message.endsWith("(10039)")){const meta=await env.NOVEX_MEDIA.head(claims.key);return new Response("Range Not Satisfiable",{status:416,headers:{"Content-Range":"bytes */"+(meta?.size||0)}})}throw e}
 if(!obj)return new Response("Not found",{status:404});
 obj.writeHttpMetadata(h);h.set("Content-Type","video/mp4");h.set("Accept-Ranges","bytes");h.set("Cache-Control","private, no-store");h.set("X-Content-Type-Options","nosniff");h.set("Content-Length",String(obj.range?.length??obj.size));if(obj.httpEtag)h.set("ETag",obj.httpEtag);
 if(claims.purpose==="download"){const filename=String(claims.filename||"novex-video.mp4").replace(/[^a-zA-Z0-9._-]/g,"_").slice(0,100);h.set("Content-Disposition",'attachment; filename="'+filename+'"')}
 const range=obj.range;
 if(range&&typeof range.offset==="number"&&typeof range.length==="number"&&range.length>0&&range.length<obj.size){h.set("Content-Range","bytes "+range.offset+"-"+(range.offset+range.length-1)+"/"+obj.size);return new Response(obj.body,{status:206,headers:h})}
 return new Response(obj.body,{status:200,headers:h});
}

async function createUpload(request, env, auth) {
  const parsed = await readJson(request);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const body = parsed.body || {};
  const provider = body.provider || "cloudflare_r2";
  if (provider !== "cloudflare_r2") return json({ error: "New Novex uploads must use Cloudflare R2." }, 400);
  if (env.R2_UPLOADS_ENABLED !== "true" || !env.NOVEX_MEDIA || !env.MEDIA_SIGNING_SECRET) return json({ error: "R2 uploads are not enabled yet." }, 503);
  if (!isUuid(body.title_id)) return json({ error: "A valid title_id is required" }, 400);
  if (body.episode_id != null && !isUuid(body.episode_id)) return json({ error: "Invalid episode_id" }, 400);
  const assetKind = body.asset_kind || "main";
  if (!["main", "trailer", "preview", "bonus"].includes(assetKind)) return json({ error: "Invalid asset_kind" }, 400);
  const maxDuration = Number(body.max_duration_seconds || 10800);
  if (!Number.isInteger(maxDuration) || maxDuration < 1 || maxDuration > 36000) {
    return json({ error: "Maximum duration must be between 1 and 36,000 seconds" }, 400);
  }
  const title = await titleForUpload(env, body.title_id, auth.token);
  if (!title) return json({ error: "Title not found or not accessible to this account" }, 404);
  const episodic = ["series", "anime"].includes(title.content_type);
  if (episodic && assetKind === "main" && !body.episode_id) return json({ error: "Choose an episode before uploading a series or anime main video." }, 400);
  if (!episodic && body.episode_id) return json({ error: "Only series and anime videos can be attached to an episode." }, 400);
  if (!await hasCreatorDistributionDeclaration(env, body.title_id, auth.token)) {
    return json({ error: "Upload blocked: this title needs an active, verified creator distribution declaration." }, 409);
  }
  if (body.episode_id) {
    const episodeRes = await sb(env, "/rest/v1/episodes?select=id,season_id,is_published&id=eq." + body.episode_id, {}, auth.token);
    if (!episodeRes.ok) return json({ error: "Unable to validate episode" }, 502);
    const episodes = await episodeRes.json();
    if (!episodes[0]) return json({ error: "Episode not found" }, 404);
    const seasonRes = await sb(env, "/rest/v1/seasons?select=id,title_id&id=eq." + episodes[0].season_id, {}, auth.token);
    if (!seasonRes.ok) return json({ error: "Unable to validate episode season" }, 502);
    const seasons = await seasonRes.json();
    if (!seasons[0] || seasons[0].title_id !== body.title_id) return json({ error: "Episode does not belong to this title" }, 400);
  }
  const assetResponse = await sb(env, "/rest/v1/video_assets", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      title_id: body.title_id,
      episode_id: body.episode_id || null,
      asset_kind: assetKind,
      provider,
      processing_status: "awaiting_upload",
      is_primary: assetKind === "main",
      created_by: auth.user.id
    })
  }, auth.token);
  if (!assetResponse.ok) { const detail = (await assetResponse.text()).slice(0, 900); console.error(JSON.stringify({ event: "video_asset_insert_failed", status: assetResponse.status, detail })); return json({ error: "Could not create video asset record: " + detail }, assetResponse.status >= 400 && assetResponse.status < 600 ? 502 : 502); }
  const assets = await assetResponse.json();
  const asset = assets[0];
  if (!asset?.id) return json({ error: "Video asset record was not returned" }, 502);
  const jobResponse = await sb(env, "/rest/v1/novex_upload_jobs", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ video_asset_id: asset.id, requested_by: auth.user.id, status: "requested" })
  }, auth.token);
  if (!jobResponse.ok) {
    await updateRow(env, "video_assets", asset.id, { processing_status: "error" }, auth.token);
    const detail = (await jobResponse.text()).slice(0, 900); console.error(JSON.stringify({ event: "upload_job_insert_failed", status: jobResponse.status, detail })); return json({ error: "Could not create upload job: " + detail }, 502);
  }
  const jobs = await jobResponse.json();
  const job = jobs[0];
  if (!job?.id) return json({ error: "Upload job was not returned" }, 502);
  return json({
    job_id: job.id,
    video_asset_id: asset.id,
    title: title.title,
    asset_kind: assetKind,
    provider,
    upload_endpoint: new URL("/v1/admin/uploads/" + job.id + (provider === "cloudflare_r2" ? "/r2" : "/tus"), request.url).toString(),
    max_upload_bytes: MAX_UPLOAD_BYTES,
    resumable: true,
    ...(provider === "cloudflare_r2" ? { part_size_bytes: R2_PART_SIZE, accepted_mime_types: ["video/mp4"] } : {})
  }, 201);
}
async function provisionTus(request, env, auth, jobId) {
  if (!env.CLOUDFLARE_STREAM_API_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID) {
    return json({ error: "Media uploads are not configured yet. The Stream API token and account ID must be added to the media Worker." }, 503);
  }
  const length = Number(request.headers.get("Upload-Length") || 0);
  if (!Number.isSafeInteger(length) || length < 1 || length > MAX_UPLOAD_BYTES) {
    return json({ error: "Upload size must be between 1 byte and 1 GB." }, 413);
  }
  if (request.headers.get("Tus-Resumable") !== "1.0.0") return json({ error: "Tus-Resumable 1.0.0 is required" }, 412);
  const jobRes = await sb(env, "/rest/v1/novex_upload_jobs?select=id,status,video_asset_id,requested_by&id=eq." +
    jobId + "&requested_by=eq." + auth.user.id, {}, auth.token);
  if (!jobRes.ok) return json({ error: "Unable to load upload job" }, 502);
  const jobs = await jobRes.json();
  const job = jobs[0];
  if (!job || job.status !== "requested" || !job.video_asset_id) return json({ error: "Upload job is not available" }, 404);
  const assetRes = await sb(env, "/rest/v1/video_assets?select=id,title_id,asset_kind&id=eq." + job.video_asset_id, {}, auth.token);
  if (!assetRes.ok) return json({ error: "Unable to load video asset" }, 502);
  const assets = await assetRes.json();
  const asset = assets[0];
  if (!asset || !await hasCreatorDistributionDeclaration(env, asset.title_id, auth.token)) {
    return json({ error: "An active, verified creator distribution declaration is required before upload." }, 409);
  }
  const title = await titleForUpload(env, asset.title_id, auth.token);
  if (!title) return json({ error: "Title is no longer available" }, 404);
  const uploadMetadata = [
    "maxDurationSeconds " + b64("10800"),
    "requiresignedurls",
    "name " + b64("Novex - " + title.title + " - " + asset.asset_kind)
  ].join(",");
  const endpoint = "https://api.cloudflare.com/client/v4/accounts/" +
    encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID) + "/stream?direct_user=true";
  const streamResponse = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + env.CLOUDFLARE_STREAM_API_TOKEN,
      "Tus-Resumable": "1.0.0",
      "Upload-Length": String(length),
      "Upload-Metadata": uploadMetadata,
      "Upload-Creator": auth.user.id
    }
  });
  if (!streamResponse.ok) {
    const detail = (await streamResponse.text()).slice(0, 800);
    await updateRow(env, "novex_upload_jobs", job.id, { status: "failed", error_message: "Stream upload URL creation failed (" + streamResponse.status + ")" }, auth.token);
    await updateRow(env, "video_assets", asset.id, { processing_status: "error" }, auth.token);
    console.error(JSON.stringify({ event: "stream_upload_provision_failed", status: streamResponse.status, detail }));
    return json({ error: "Cloudflare Stream could not create an upload URL.", stream_status: streamResponse.status, stream_detail: detail }, 502);
  }
  const location = streamResponse.headers.get("Location");
  const mediaId = streamResponse.headers.get("stream-media-id");
  if (!location || !mediaId) return json({ error: "Stream did not return the expected resumable upload headers" }, 502);
  const assetUpdated = await updateRow(env, "video_assets", asset.id, {
    provider_video_id: mediaId,
    processing_status: "uploading"
  }, auth.token);
  const jobUpdated = await updateRow(env, "novex_upload_jobs", job.id, {
    provider_upload_id: mediaId,
    status: "uploading",
    error_message: null
  }, auth.token);
  if (!assetUpdated || !jobUpdated) return json({ error: "Upload was provisioned, but the Novex upload record could not be updated. Contact an administrator." }, 502);
  return new Response(null, {
    status: streamResponse.status || 201,
    headers: {
      "Location": location,
      "stream-media-id": mediaId,
      "Tus-Resumable": "1.0.0",
      "Cache-Control": "no-store"
    }
  });
}
async function hasPremiumAccess(env, userId, token) {
  const [subscriptionsRes, entitlementsRes] = await Promise.all([
    sb(env, "/rest/v1/subscriptions?select=plan_name,status,starts_at,expires_at&user_id=eq." + userId + "&status=eq.active", {}, token),
    sb(env, "/rest/v1/user_entitlements?select=entitlement_code,starts_at,expires_at&user_id=eq." + userId, {}, token)
  ]);
  if (!subscriptionsRes.ok || !entitlementsRes.ok) return false;
  const now = Date.now();
  const activeWindow = row => (!row.starts_at || Date.parse(row.starts_at) <= now) &&
    (!row.expires_at || Date.parse(row.expires_at) > now);
  const subscription = (await subscriptionsRes.json()).some(row =>
    activeWindow(row) && /premium|ultimate|all.?access/i.test(String(row.plan_name || ""))
  );
  const entitlement = (await entitlementsRes.json()).some(row =>
    activeWindow(row) && ["premium", "premium_access", "novex_premium", "streaming_premium", "all_access"].includes(
      String(row.entitlement_code || "").toLowerCase()
    )
  );
  return subscription || entitlement;
}
async function r2PlaybackFallback(env,request,title,asset,auth,body,isLimitedTimeFree,activeOffer,extra={}){
 if(!asset.provider_object_key||!env.NOVEX_MEDIA||!env.MEDIA_SIGNING_SECRET)return json({error:"R2 playback is not configured for this asset."},503);
 const expiresAt=Math.floor(Date.now()/1000)+3600;
 const signed=await signMedia(env,{asset_id:asset.id,key:asset.provider_object_key,user_id:auth.user.id,title_id:title.id,episode_id:body.episode_id||null,purpose:"stream",exp:expiresAt});
 return json({title:title.title,content_type:title.content_type,is_limited_time_free:isLimitedTimeFree,limited_time_free_ends_at:activeOffer?.ends_at||null,runtime_seconds:Number(asset.duration_seconds||title.runtime_seconds||0),playback:{mp4:new URL("/v1/media/"+asset.id+"?token="+encodeURIComponent(signed),request.url).toString(),quality:"original",adaptive:false},analytics_session_id:null,expires_at:new Date(expiresAt*1000).toISOString(),...extra});
}

async function createPlaybackToken(request, env, auth) {
  const parsed = await readJson(request);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const body = parsed.body || {};
  if (!isUuid(body.title_id) || (body.episode_id != null && !isUuid(body.episode_id)) || (body.client_session_key != null && !isUuid(body.client_session_key))) {
    return json({ error: "A valid title_id and optional episode_id are required." }, 400);
  }
  const titleRes = await sb(env, "/rest/v1/titles?select=id,title,content_type,status,is_premium,runtime_seconds&id=eq." +
    body.title_id + "&status=eq.published", {}, auth.token);
  if (!titleRes.ok) return json({ error: "Unable to validate title access." }, 502);
  const title = (await titleRes.json())[0];
  if (!title) return json({ error: "This title is not available." }, 404);
  const rightsRes = await sb(env, "/rest/v1/rpc/novex_viewer_can_stream_title", {
    method: "POST",
    body: JSON.stringify({ p_title_id: title.id })
  }, auth.token);
  if (!rightsRes.ok) return json({ error: "Unable to verify the title distribution declaration." }, 502);
  if (await rightsRes.json() !== true) {
    return json({ error: "This title does not currently have an active distribution declaration." }, 403);
  }
  const distribution = await activeDistributionPermission(env, title.id, request.cf?.country, false);
  if (!distribution.ok) return json({ error: "Unable to verify the title's distribution territory." }, 502);
  if (!distribution.allowed) return json({ error: "This title is not currently licensed for streaming in your region." }, 403);
  const episodic = ["series", "anime"].includes(title.content_type);
  if (episodic && !body.episode_id) return json({ error: "Choose an episode to watch." }, 400);
  if (!episodic && body.episode_id) return json({ error: "This title does not use episodes." }, 400);
  if (body.episode_id) {
    const episodeRes = await sb(env, "/rest/v1/episodes?select=id,season_id,is_published&id=eq." + body.episode_id, {}, auth.token);
    if (!episodeRes.ok) return json({ error: "Unable to validate episode." }, 502);
    const episode = (await episodeRes.json())[0];
    if (!episode) return json({ error: "Episode not found." }, 404);
    if (episode.is_published !== true) return json({ error: "This episode is not published yet." }, 404);
    const seasonRes = await sb(env, "/rest/v1/seasons?select=id,title_id&id=eq." + episode.season_id, {}, auth.token);
    if (!seasonRes.ok || (await seasonRes.json())[0]?.title_id !== title.id) {
      return json({ error: "Episode does not belong to this title." }, 400);
    }
  }
  const offerNow = new Date().toISOString();
  const offerQuery = new URLSearchParams({
    select: "id,label,starts_at,ends_at",
    title_id: "eq." + title.id,
    enabled: "eq.true",
    starts_at: "lte." + offerNow,
    ends_at: "gt." + offerNow,
    limit: "1"
  });
  const offerRes = await sb(env, "/rest/v1/limited_time_free_offers?" + offerQuery.toString(), {}, auth.token);
  if (!offerRes.ok) return json({ error: "Unable to verify limited-time offer status." }, 502);
  const activeOffer = (await offerRes.json())[0] || null;
  const isLimitedTimeFree = Boolean(activeOffer);
  if (title.is_premium && !isLimitedTimeFree && !await hasPremiumAccess(env, auth.user.id, auth.token)) {
    return json({ error: "This is a Premium title. An active Novex Premium entitlement is required." }, 402);
  }
  const assetQuery = new URLSearchParams({
    select: "id,provider,provider_video_id,provider_object_key,duration_seconds,mime_type,file_size_bytes",
    title_id: "eq." + title.id,
    episode_id: body.episode_id ? "eq." + body.episode_id : "is.null",
    asset_kind: "eq.main",
    processing_status: "eq.ready",
    is_primary: "eq.true",
    limit: "1"
  });
  const assetRes = await sb(env, "/rest/v1/video_assets?" + assetQuery.toString(), {}, auth.token);
  if (!assetRes.ok) return json({ error: "Unable to load the ready video asset." }, 502);
  const asset = (await assetRes.json())[0];
  if (!asset) return json({ error: "This title does not have a ready video yet." }, 409);
  if (asset.provider === "cloudflare_r2") return r2PlaybackFallback(env,request,title,asset,auth,body,isLimitedTimeFree,activeOffer);
  if (!asset.provider_video_id || !(asset.provider === "cloudflare_stream" || asset.provider === "cloudflare_r2")) return json({ error: "This video asset has an unsupported storage configuration." }, 409);
  if (!env.CLOUDFLARE_STREAM_API_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID) return json({ error: "Stream playback is not configured." }, 503);
  const apiBase = "https://api.cloudflare.com/client/v4/accounts/" +
    encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID) + "/stream/" + encodeURIComponent(asset.provider_video_id);
  const headers = { Authorization: "Bearer " + env.CLOUDFLARE_STREAM_API_TOKEN };
  const detailRes = await fetch(apiBase, { headers });
  if (!detailRes.ok) {
    console.error(JSON.stringify({ event: "stream_video_details_failed", status: detailRes.status }));
    if (asset.provider === "cloudflare_r2") return r2PlaybackFallback(env,request,title,asset,auth,body,isLimitedTimeFree,activeOffer,{encoding_state:"original_fallback"});
    return json({ error: "Could not verify video processing status." }, 502);
  }
  const detailPayload = await detailRes.json();
  const video = detailPayload?.result;
  if (!detailPayload?.success || !video?.playback?.hls) {
    if (asset.provider === "cloudflare_r2") return r2PlaybackFallback(env,request,title,asset,auth,body,isLimitedTimeFree,activeOffer,{encoding_state:"original_fallback"});
    return json({ error: "Cloudflare Stream did not return playback details." }, 502);
  }
  if (video.readyToStream !== true || video.status?.state !== "ready" || Number(video.status?.pctComplete || 0) < 100) {
    if (asset.provider === "cloudflare_r2") return r2PlaybackFallback(env,request,title,asset,auth,body,isLimitedTimeFree,activeOffer,{encoding_state:video.status?.state||"processing"});
    return json({ error: "Video processing is not complete yet. Please try again shortly." }, 409);
  }
  if (video.requireSignedURLs !== true) {
    return json({ error: "This video is not protected by signed playback URLs. Ask an administrator to secure the asset." }, 409);
  }
  if (video.readyToStream !== true || video.status?.state !== "ready" || Number(video.status?.pctComplete || 0) < 100) {
    return json({ error: "Video processing is not complete yet. Please try again shortly." }, 409);
  }
  const expiresAt = Math.floor(Date.now() / 1000) + 4 * 60 * 60;
  const tokenRes = await fetch(apiBase + "/token", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      exp: expiresAt,
    })
  });
  if (!tokenRes.ok) {
    console.error(JSON.stringify({ event: "stream_signed_token_failed", status: tokenRes.status }));
    return json({ error: "Could not create a secure playback session." }, 502);
  }
  const tokenPayload = await tokenRes.json();
  const signedToken = tokenPayload?.result?.token;
  if (!tokenPayload?.success || !signedToken) return json({ error: "Cloudflare Stream did not return a signed playback token." }, 502);
  let analyticsSessionId = null;
  if (env.SUPABASE_SECRET_KEY && isUuid(body.client_session_key)) {
    const recentSince = new Date(Date.now() - 30000).toISOString();
    const recentQuery = new URLSearchParams({ select: "id", user_id: "eq." + auth.user.id, title_id: "eq." + title.id, episode_id: body.episode_id ? "eq." + body.episode_id : "is.null", started_at: "gte." + recentSince, order: "started_at.desc", limit: "1" });
    const recent = await serviceSb(env, "/rest/v1/playback_sessions?" + recentQuery.toString());
    if (recent?.ok) analyticsSessionId = (await recent.json())[0]?.id || null;
    if (!analyticsSessionId) {
      const sessionRes = await serviceSb(env, "/rest/v1/playback_sessions", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ user_id: auth.user.id, title_id: title.id, episode_id: body.episode_id || null, client_session_key: body.client_session_key }) });
      if (sessionRes?.ok) analyticsSessionId = (await sessionRes.json())[0]?.id || null;
      else if (sessionRes?.status === 409) { const existing = await serviceSb(env, "/rest/v1/playback_sessions?select=id&user_id=eq." + auth.user.id + "&client_session_key=eq." + body.client_session_key); if (existing?.ok) analyticsSessionId = (await existing.json())[0]?.id || null; }
      else console.error(JSON.stringify({ event: "playback_analytics_session_create_failed", status: sessionRes?.status || 0 }));
    }
  }
  return json({
    title: title.title,
    content_type: title.content_type,
    is_limited_time_free: isLimitedTimeFree,
    limited_time_free_ends_at: activeOffer?.ends_at || null,
    runtime_seconds: Number(asset.duration_seconds || title.runtime_seconds || 0),
    playback: {
      hls: video.playback.hls.replace(asset.provider_video_id, signedToken),
      dash: video.playback.dash ? video.playback.dash.replace(asset.provider_video_id, signedToken) : null
    },
    analytics_session_id: analyticsSessionId,
    expires_at: new Date(expiresAt * 1000).toISOString()
  });
}


const MAX_ARTWORK_BYTES = 8 * 1024 * 1024;
function validImageSignature(bytes, type) {
  if (type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === "image/png") return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (type === "image/webp") return String.fromCharCode(...bytes.slice(0,4)) === "RIFF" && String.fromCharCode(...bytes.slice(8,12)) === "WEBP";
  if (type === "image/avif") return String.fromCharCode(...bytes.slice(4,12)).includes("ftypavif") || String.fromCharCode(...bytes.slice(4,12)).includes("ftypavis");
  return false;
}
async function uploadTitleArtwork(request, env, auth) {
  if (!env.NOVEX_ASSETS) return json({ error: "Artwork storage is not configured." }, 503);
  let form;
  try { form = await request.formData(); } catch { return json({ error: "A multipart image upload is required." }, 400); }
  const titleId = String(form.get("title_id") || "");
  const kind = String(form.get("kind") || "");
  const file = form.get("file");
  if (!isUuid(titleId) || !["poster", "backdrop"].includes(kind) || !file || typeof file.arrayBuffer !== "function") {
    return json({ error: "Choose a title, artwork type and image file." }, 400);
  }
  if (file.size < 1 || file.size > MAX_ARTWORK_BYTES) return json({ error: "Artwork must be between 1 byte and 8 MB." }, 413);
  const contentType = String(file.type || "").toLowerCase();
  if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(contentType)) {
    return json({ error: "Use a JPG, PNG, WebP or AVIF image. SVG files are not accepted." }, 415);
  }
  const signature = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!validImageSignature(signature, contentType)) return json({ error: "The selected file does not match its image format." }, 415);
  const titleCheck = await sb(env, "/rest/v1/titles?select=id&id=eq." + titleId, {}, auth.token);
  if (!titleCheck.ok || !(await titleCheck.json()).length) return json({ error: "Title not found or not editable by this account." }, 404);
  const ext = ({ "image/jpeg":"jpg", "image/png":"png", "image/webp":"webp", "image/avif":"avif" })[contentType];
  const key = "artwork/" + titleId + "/" + kind + "-" + crypto.randomUUID() + "." + ext;
  try {
    await env.NOVEX_ASSETS.put(key, file.stream(), { httpMetadata: { contentType, cacheControl: "public, max-age=31536000, immutable" }, customMetadata: { title_id: titleId, artwork_kind: kind } });
  } catch (error) {
    console.error(JSON.stringify({ event: "artwork_r2_upload_failed", title_id: titleId, error: error instanceof Error ? error.message : "unknown" }));
    return json({ error: "Artwork could not be stored. Please retry." }, 502);
  }
  const column = kind === "poster" ? "poster_object_key" : "backdrop_object_key";
  const saved = await sb(env, "/rest/v1/titles?id=eq." + titleId, {
    method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ [column]: key })
  }, auth.token);
  if (!saved.ok || !(await saved.json().catch(() => [])).length) {
    await env.NOVEX_ASSETS.delete(key).catch(() => {});
    return json({ error: "Artwork was uploaded but could not be attached to the title. Please retry." }, 502);
  }
  return json({ uploaded: true, title_id: titleId, kind, object_key: key, url: new URL("/v1/artwork/" + titleId + "/" + kind, request.url).toString() }, 201);
}
async function serveTitleArtwork(env, titleId, kind) {
  if (!env.NOVEX_ASSETS || !isUuid(titleId) || !["poster", "backdrop"].includes(kind)) return new Response("Not found", { status: 404 });
  const column = kind === "poster" ? "poster_object_key" : "backdrop_object_key";
  const query = new URLSearchParams({ select: "id,status," + column, id: "eq." + titleId, status: "eq.published" });
  const response = await serviceSb(env, "/rest/v1/titles?" + query.toString());
  if (!response?.ok) return new Response("Not found", { status: 404 });
  const rows = await response.json();
  const key = rows?.[0]?.[column];
  if (!key || !key.startsWith("artwork/" + titleId + "/")) return new Response("Not found", { status: 404 });
  const object = await env.NOVEX_ASSETS.get(key);
  if (!object) return new Response("Not found", { status: 404 });
  const headers = new Headers({
    "Content-Type": object.httpMetadata?.contentType || "application/octet-stream",
    "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
    "X-Content-Type-Options": "nosniff",
    "Content-Length": String(object.size || 0)
  });
  if (object.httpEtag) headers.set("ETag", object.httpEtag);
  return new Response(object.body, { status: 200, headers });
}
async function prepareMovieDownload(request, env, auth) {
  const parsed = await readJson(request);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  const body = parsed.body || {};
  if (!isUuid(body.title_id) || (body.episode_id != null && !isUuid(body.episode_id))) {
    return json({ error: "A valid title_id and optional episode_id are required." }, 400);
  }
  const titleRes = await sb(env, "/rest/v1/titles?select=id,title,content_type,status,is_premium&id=eq." + body.title_id + "&status=eq.published", {}, auth.token);
  if (!titleRes.ok) return json({ error: "Unable to validate content access." }, 502);
  const title = (await titleRes.json())[0];
  if (!title) return json({ error: "This title is not available." }, 404);
  const episodic = ["series", "anime"].includes(title.content_type);
  const downloadableMovie = ["movie", "short_film"].includes(title.content_type);
  if (!episodic && !downloadableMovie) return json({ error: "Downloads are not supported for this content type." }, 403);
  if (episodic && !body.episode_id) return json({ error: "Choose an episode before downloading this series or anime." }, 400);
  if (!episodic && body.episode_id) return json({ error: "Movies do not use episode downloads." }, 400);
  let episode = null;
  if (body.episode_id) {
    const episodeRes = await sb(env, "/rest/v1/episodes?select=id,season_id,episode_number,title&id=eq." + body.episode_id, {}, auth.token);
    if (!episodeRes.ok) return json({ error: "Unable to validate episode." }, 502);
    episode = (await episodeRes.json())[0];
    if (!episode) return json({ error: "Episode not found." }, 404);
    const seasonRes = await sb(env, "/rest/v1/seasons?select=id,title_id,season_number&id=eq." + episode.season_id, {}, auth.token);
    if (!seasonRes.ok) return json({ error: "Unable to validate episode season." }, 502);
    const season = (await seasonRes.json())[0];
    if (!season || season.title_id !== title.id) return json({ error: "This episode does not belong to the selected title." }, 400);
    episode.season_number = season.season_number;
  }
  const downloadRights = await activeDistributionPermission(env, title.id, request.cf?.country, true);
  if (!downloadRights.ok) return json({ error: "Unable to verify download rights." }, 502);
  if (!downloadRights.allowed) return json({ error: "Downloads are not enabled for this title or episode, or are not licensed in your region." }, 403);
  if (title.is_premium && !await hasPremiumAccess(env, auth.user.id, auth.token)) {
    return json({ error: "A Premium entitlement is required for this Premium title." }, 402);
  }
  const assetQuery = new URLSearchParams({
    select: "id,provider,provider_video_id,provider_object_key,file_size_bytes,duration_seconds",
    title_id: "eq." + title.id,
    episode_id: body.episode_id ? "eq." + body.episode_id : "is.null",
    asset_kind: "eq.main",
    processing_status: "eq.ready",
    is_primary: "eq.true",
    limit: "1"
  });
  const assetRes = await sb(env, "/rest/v1/video_assets?" + assetQuery.toString(), {}, auth.token);
  if (!assetRes.ok) return json({ error: "Unable to load the ready video asset." }, 502);
  const asset = (await assetRes.json())[0];
  if (!asset) return json({ error: "This video does not have a ready primary asset yet." }, 409);
  const baseName = String(title.title || "novex-content").normalize("NFKD").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 75) || "novex-content";
  const episodePart = episode ? "-S" + String(episode.season_number || 1).padStart(2, "0") + "E" + String(episode.episode_number || 1).padStart(2, "0") : "";
  const safeName = (baseName + episodePart).slice(0, 90);
  if (asset.provider === "cloudflare_r2") {
    if (!asset.provider_object_key || !env.NOVEX_MEDIA || !env.MEDIA_SIGNING_SECRET) return json({ error: "R2 download is not configured for this asset." }, 503);
    let storedObject;
    try { storedObject = await env.NOVEX_MEDIA.head(asset.provider_object_key); }
    catch (error) { console.error(JSON.stringify({ event: "r2_download_head_failed", asset_id: asset.id, error: error?.message || "unknown" })); return json({ error: "Novex could not verify the stored video in R2. Please retry shortly." }, 502); }
    if (!storedObject) return json({ error: "The video file is missing from R2. Please contact Novex support." }, 404);
    if (Number(asset.file_size_bytes) > 0 && storedObject.size !== Number(asset.file_size_bytes)) return json({ error: "The stored video failed its file-size check. Please contact Novex support." }, 409);
    const expiresAt = Math.floor(Date.now() / 1000) + 30 * 60;
    const fileName = safeName + ".mp4";
    const signed = await signMedia(env, { asset_id: asset.id, key: asset.provider_object_key, user_id: auth.user.id, title_id: title.id, episode_id: body.episode_id || null, purpose: "download", filename: fileName, exp: expiresAt });
    const expiresIso = new Date(expiresAt * 1000).toISOString();
    const recordRes = await serviceSb(env, "/rest/v1/download_records", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ user_id: auth.user.id, title_id: title.id, episode_id: episode?.id || null, title_snapshot: episode ? title.title + " · " + (episode.title || "Episode " + episode.episode_number) : title.title, file_name: fileName, status: "link_issued", country_code: String(request.cf?.country || "").toUpperCase() || null, expires_at: expiresIso }) });
    if (!recordRes?.ok) return json({ error: "The download was prepared, but Novex could not save its download record. Please retry." }, 502);
    const record = (await recordRes.json())[0];
    return json({ status: "ready", download_id: record?.id || null, title: episode ? title.title + " · " + (episode.title || "Episode " + episode.episode_number) : title.title, file_name: fileName, download_url: new URL("/v1/media/" + asset.id + "?token=" + encodeURIComponent(signed), request.url).toString(), expires_at: expiresIso });
  }
  if (asset.provider !== "cloudflare_stream" || !asset.provider_video_id) return json({ error: "This video asset has an unsupported storage configuration." }, 409);
  if (!env.CLOUDFLARE_STREAM_API_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID) return json({ error: "Download service is not configured." }, 503);
  const apiBase = "https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID) + "/stream/" + encodeURIComponent(asset.provider_video_id);
  const headers = { Authorization: "Bearer " + env.CLOUDFLARE_STREAM_API_TOKEN };
  const detailRes = await fetch(apiBase, { headers });
  if (!detailRes.ok) return json({ error: "Could not verify video processing status." }, 502);
  const detailPayload = await detailRes.json();
  const video = detailPayload?.result;
  if (!detailPayload?.success || !video?.playback?.hls) return json({ error: "Cloudflare Stream did not return video details." }, 502);
  if (video.requireSignedURLs !== true) return json({ error: "This video is not protected by signed URLs. Ask an administrator to secure the asset." }, 409);
  if (video.readyToStream !== true || video.status?.state !== "ready" || Number(video.status?.pctComplete || 0) < 100) return json({ error: "Video processing is not complete yet." }, 409);
  let downloadsRes = await fetch(apiBase + "/downloads", { headers });
  if (!downloadsRes.ok) return json({ error: "Could not check MP4 download preparation." }, 502);
  let downloadsPayload = await downloadsRes.json();
  let mp4 = downloadsPayload?.result?.default;
  if (!mp4) {
    downloadsRes = await fetch(apiBase + "/downloads/default", { method: "POST", headers });
    if (!downloadsRes.ok) return json({ error: "Cloudflare Stream could not prepare the MP4 download." }, 502);
    downloadsPayload = await downloadsRes.json();
    mp4 = downloadsPayload?.result?.default;
  }
  if (!downloadsPayload?.success || !mp4) return json({ error: "Cloudflare Stream did not return MP4 download status." }, 502);
  if (mp4.status !== "ready") return json({ status: "preparing", percent_complete: Number(mp4.percentComplete || 0), message: "Secure MP4 is being prepared. Try again shortly." }, 202);
  const expiresAt = Math.floor(Date.now() / 1000) + 30 * 60;
  const tokenRes = await fetch(apiBase + "/token", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ exp: expiresAt, downloadable: true })
  });
  if (!tokenRes.ok) return json({ error: "Could not create a secure download link." }, 502);
  const tokenPayload = await tokenRes.json();
  const signedToken = tokenPayload?.result?.token;
  if (!tokenPayload?.success || !signedToken) return json({ error: "Cloudflare Stream did not return a signed download token." }, 502);
  const signedBase = video.playback.hls.replace(asset.provider_video_id, signedToken).replace(/\/manifest\/video\.m3u8(?:\?.*)?$/, "");
  const fileName = safeName + ".mp4";
  const expiresIso = new Date(expiresAt * 1000).toISOString();
  const recordRes = await serviceSb(env, "/rest/v1/download_records", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      user_id: auth.user.id,
      title_id: title.id,
      episode_id: episode?.id || null,
      title_snapshot: episode ? title.title + " · " + (episode.title || "Episode " + episode.episode_number) : title.title,
      file_name: fileName,
      status: "link_issued",
      country_code: String(request.cf?.country || "").toUpperCase() || null,
      expires_at: expiresIso
    })
  });
  if (!recordRes?.ok) {
    console.error(JSON.stringify({ event: "download_record_insert_failed", status: recordRes?.status || 0 }));
    return json({ error: "The download was prepared, but Novex could not save its download record. Please retry." }, 502);
  }
  const record = (await recordRes.json())[0];
  return json({
    status: "ready",
    download_id: record?.id || null,
    title: episode ? title.title + " · " + (episode.title || "Episode " + episode.episode_number) : title.title,
    file_name: fileName,
    download_url: signedBase + "/downloads/default.mp4?filename=" + encodeURIComponent(safeName),
    expires_at: expiresIso
  });
}

async function viewerDownloadHistory(env, auth) {
  const query = new URLSearchParams({ select: "id,title_id,episode_id,title_snapshot,file_name,status,issued_at,expires_at", user_id: "eq." + auth.user.id, order: "issued_at.desc", limit: "100" });
  const response = await serviceSb(env, "/rest/v1/download_records?" + query.toString());
  if (!response?.ok) return json({ error: "Download history is temporarily unavailable." }, 502);
  return json({ items: await response.json() });
}
async function adminDownloadSummary(env, auth) {
  const query = new URLSearchParams({ select: "id,user_id,title_id,status,issued_at", order: "issued_at.desc", limit: "10000" });
  const response = await serviceSb(env, "/rest/v1/download_records?" + query.toString());
  if (!response?.ok) return json({ error: "Download analytics are temporarily unavailable." }, 502);
  const rows = await response.json();
  const grouped = new Map();
  for (const row of rows) {
    const item = grouped.get(row.title_id) || { title_id: row.title_id, requests: 0, unique_users: new Set(), latest_request: row.issued_at };
    item.requests++;
    item.unique_users.add(row.user_id);
    if (row.issued_at > item.latest_request) item.latest_request = row.issued_at;
    grouped.set(row.title_id, item);
  }
  const titleIds = [...grouped.keys()];
  let titles = [];
  if (titleIds.length) {
    const titleRes = await serviceSb(env, "/rest/v1/titles?select=id,title,content_type&id=in.(" + titleIds.join(",") + ")");
    if (titleRes?.ok) titles = await titleRes.json();
  }
  const titleMap = new Map(titles.map(t => [t.id, t]));
  const items = [...grouped.values()].map(x => ({ ...x, unique_users: x.unique_users.size, title: titleMap.get(x.title_id)?.title || "Deleted title", content_type: titleMap.get(x.title_id)?.content_type || "unknown" })).sort((a,b) => b.requests-a.requests);
  return json({ total_requests: rows.length, unique_users: new Set(rows.map(x => x.user_id)).size, items });
}
async function requireAdmin(request, env) {
  const auth = await session(request, env);
  if (!auth) return { error: json({ error: "Authentication required" }, 401) };
  const profileRes = await sb(env, "/rest/v1/profiles?select=role&id=eq." + auth.user.id, {}, auth.token);
  if (!profileRes.ok) return { error: json({ error: "Unable to verify administrator access" }, 502) };
  const profile = (await profileRes.json())[0];
  if (profile?.role === "admin") return { auth };
  const teamRes = await sb(env, "/rest/v1/novex_team_members?select=role,is_active&user_id=eq." + auth.user.id + "&is_active=eq.true", {}, auth.token);
  if (!teamRes.ok) return { error: json({ error: "Unable to verify administrator team access" }, 502) };
  const team = await teamRes.json();
  if (!team.some(row => row.is_active && ["admin", "super_admin"].includes(row.role))) {
    return { error: json({ error: "Only administrators can permanently delete movies" }, 403) };
  }
  return { auth };
}
async function deleteTitle(env, auth, titleId) {
  if (!isUuid(titleId)) return json({ error: "A valid content title ID is required" }, 400);
  const titleRes = await sb(env, "/rest/v1/titles?select=id,title,content_type&id=eq." + titleId, {}, auth.token);
  if (!titleRes.ok) return json({ error: "Unable to load the content record" }, 502);
  const title = (await titleRes.json())[0];
  if (!title) return json({ error: "Content not found" }, 404);

  const assetsRes = await sb(env, "/rest/v1/video_assets?select=id,provider,provider_video_id,provider_object_key&title_id=eq." + titleId, {}, auth.token);
  if (!assetsRes.ok) return json({ error: "Unable to load the content's video assets" }, 502);
  const assets = await assetsRes.json();
  const streamIds = [...new Set(assets.filter(a => a.provider_video_id).map(a => a.provider_video_id))];
  const r2Assets = assets.filter(a => a.provider === "cloudflare_r2" && a.provider_object_key);
  let deletedStreamVideos = 0, deletedR2Objects = 0;

  if (streamIds.length && (!env.CLOUDFLARE_STREAM_API_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID)) {
    return json({ error: "Stream deletion is not configured. The content was not deleted." }, 503);
  }
  if (r2Assets.length && !env.NOVEX_MEDIA) {
    return json({ error: "R2 storage is unavailable. The content was not deleted." }, 503);
  }

  // Abort incomplete multipart uploads before removing their R2 objects.
  if (r2Assets.length) {
    const assetIds = r2Assets.map(a => a.id);
    const jobsRes = await sb(env, "/rest/v1/novex_upload_jobs?select=id,video_asset_id,status,provider_upload_id&video_asset_id=in.(" + assetIds.join(",") + ")", {}, auth.token);
    if (!jobsRes.ok) return json({ error: "Unable to check active R2 upload jobs. The content was not deleted." }, 502);
    const jobs = await jobsRes.json();
    for (const job of jobs) {
      if (job.status !== "uploading" || !job.provider_upload_id) continue;
      const asset = r2Assets.find(a => a.id === job.video_asset_id);
      if (!asset?.provider_object_key) continue;
      try {
        await env.NOVEX_MEDIA.resumeMultipartUpload(asset.provider_object_key, job.provider_upload_id).abort();
      } catch (e) {
        console.error(JSON.stringify({ event: "r2_multipart_abort_failed", job_id: job.id, error: e?.message || "unknown" }));
        return json({ error: "An active R2 upload could not be safely cancelled. The draft was not deleted." }, 502);
      }
    }
  }

  for (const streamId of streamIds) {
    const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" +
      encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID) + "/stream/" + encodeURIComponent(streamId), {
        method: "DELETE",
        headers: { Authorization: "Bearer " + env.CLOUDFLARE_STREAM_API_TOKEN }
      });
    if (response.status === 404) continue;
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload?.success === false) {
      console.error(JSON.stringify({ event: "stream_video_delete_failed", status: response.status }));
      return json({ error: "Cloudflare Stream could not delete one of this title's video files. The catalogue record was kept; retry deletion after checking Stream permissions." }, 502);
    }
    deletedStreamVideos++;
  }

  for (const asset of r2Assets) {
    try {
      await env.NOVEX_MEDIA.delete(asset.provider_object_key);
      deletedR2Objects++;
    } catch (e) {
      console.error(JSON.stringify({ event: "r2_object_delete_failed", asset_id: asset.id, error: e?.message || "unknown" }));
      return json({ error: "Cloudflare R2 could not delete one of this title's video files. The catalogue record was kept; retry deletion." }, 502);
    }
  }

  const deleteRes = await sb(env, "/rest/v1/titles?id=eq." + titleId, {
    method: "DELETE",
    headers: { Prefer: "return=representation" }
  }, auth.token);
  if (!deleteRes.ok) {
    const detail = await deleteRes.text().catch(() => "");
    console.error(JSON.stringify({ event: "movie_catalogue_delete_failed", status: deleteRes.status, detail: detail.slice(0, 300) }));
    return json({ error: "Video files were removed, but the content catalogue record could not be deleted. Retry or inspect database permissions." }, 502);
  }
  const removed = await deleteRes.json().catch(() => []);
  if (!Array.isArray(removed) || !removed.length) return json({ error: "Content was not deleted from the catalogue. Refresh and try again." }, 409);
  return json({ deleted: true, title: title.title, deleted_stream_videos: deletedStreamVideos, deleted_r2_objects: deletedR2Objects });
}
async function deleteVideoAsset(env, auth, assetId) {
  if (!isUuid(assetId)) return json({ error: "A valid video asset ID is required" }, 400);
  const assetRes = await sb(env, "/rest/v1/video_assets?select=id,provider,provider_video_id,provider_object_key,title_id&id=eq." + assetId, {}, auth.token);
  if (!assetRes.ok) return json({ error: "Unable to load the video asset" }, 502);
  const asset = (await assetRes.json())[0]; if (!asset) return json({ error: "Uploaded video asset not found" }, 404);
  if(asset.provider==="cloudflare_r2"&&asset.provider_object_key){const jr=await sb(env,"/rest/v1/novex_upload_jobs?select=id,status,provider_upload_id&video_asset_id=eq."+assetId,{},auth.token);if(!jr.ok)return json({error:"Unable to check this asset's active R2 upload. Its record was kept."},502);for(const job of await jr.json()){if(job.status==="uploading"&&job.provider_upload_id){try{await env.NOVEX_MEDIA.resumeMultipartUpload(asset.provider_object_key,job.provider_upload_id).abort()}catch(e){console.error(JSON.stringify({event:"r2_asset_abort_failed",asset_id:assetId,error:e?.message||"unknown"}));return json({error:"R2 could not abort this incomplete upload. Its Novex record was kept."},502)}}}}
  if (asset.provider_video_id) {
    if (!env.CLOUDFLARE_STREAM_API_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID) return json({ error: "Stream deletion is not configured; the upload record was kept." }, 503);
    const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID) + "/stream/" + encodeURIComponent(asset.provider_video_id), { method: "DELETE", headers: { Authorization: "Bearer " + env.CLOUDFLARE_STREAM_API_TOKEN } });
    if (response.status !== 404) { const payload = await response.json().catch(() => ({})); if (!response.ok || payload?.success === false) return json({ error: "Cloudflare Stream could not delete this video. Its Novex record was kept." }, 502); }
  }
  if (asset.provider === "cloudflare_r2" && asset.provider_object_key) {
    if (!env.NOVEX_MEDIA) return json({ error: "R2 deletion is not configured; the upload record was kept." }, 503);
    try { await env.NOVEX_MEDIA.delete(asset.provider_object_key); }
    catch (error) { console.error(JSON.stringify({ event: "r2_asset_delete_failed", asset_id: assetId, error: error instanceof Error ? error.message : "unknown" })); return json({ error: "R2 could not delete this video. Its Novex record was kept." }, 502); }
  }
  const jobs = await sb(env, "/rest/v1/novex_upload_jobs?video_asset_id=eq." + assetId, { method: "DELETE", headers: { Prefer: "return=minimal" } }, auth.token);
  if (!jobs.ok) return json({ error: "The video file was removed, but its upload record could not be cleared. Retry this deletion." }, 502);
  const removed = await sb(env, "/rest/v1/video_assets?id=eq." + assetId, { method: "DELETE", headers: { Prefer: "return=representation" } }, auth.token);
  if (!removed.ok) return json({ error: "The video file was removed, but its Novex asset record could not be deleted. Retry this deletion." }, 502);
  const rows = await removed.json().catch(() => []); if (!rows.length) return json({ error: "The asset record was not deleted. Refresh and retry." }, 409);
  return json({ deleted: true, title_id: asset.title_id, deleted_stream_video: Boolean(asset.provider_video_id), deleted_r2_object: Boolean(asset.provider_object_key) });
}
async function deleteAllVideoAssets(env, auth) {
  const response = await sb(env, "/rest/v1/video_assets?select=id", {}, auth.token); if (!response.ok) return json({ error: "Unable to list uploaded video assets" }, 502);
  const assets = await response.json(); let deleted = 0;
  for (const asset of assets) { const result = await deleteVideoAsset(env, auth, asset.id); if (result.status !== 200) { const detail = await result.json().catch(() => ({})); return json({ error: "Deleted " + deleted + " of " + assets.length + " uploads. " + (detail.error || "The next upload could not be deleted."), deleted_assets: deleted }, 502); } deleted++; }
  return json({ deleted: true, deleted_assets: deleted });
}
async function ensureEnglishCaptions(env, videoId) {
  const base = "https://api.cloudflare.com/client/v4/accounts/" +
    encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID) + "/stream/" + encodeURIComponent(videoId);
  const headers = { Authorization: "Bearer " + env.CLOUDFLARE_STREAM_API_TOKEN };
  try {
    const listResponse = await fetch(base + "/captions", { headers });
    if (!listResponse.ok) return { language: "en", status: "unavailable", error: "Could not inspect existing captions (" + listResponse.status + ")." };
    const listPayload = await listResponse.json();
    if (!listPayload?.success) return { language: "en", status: "unavailable", error: "Cloudflare could not list captions." };
    const existing = (Array.isArray(listPayload.result) ? listPayload.result : []).find(item => String(item.language || "").toLowerCase() === "en");
    if (existing) return { language: "en", status: existing.status || "ready", generated: existing.generated === true, label: existing.label || "English" };
    const generateResponse = await fetch(base + "/captions/en/generate", { method: "POST", headers });
    const generatePayload = await generateResponse.json().catch(() => ({}));
    if (!generateResponse.ok || !generatePayload?.success) {
      const detail = generatePayload?.errors?.map(item => item.message).filter(Boolean).join("; ") || "Caption generation request failed (" + generateResponse.status + ").";
      return { language: "en", status: "error", error: detail };
    }
    const caption = generatePayload.result || {};
    return { language: "en", status: caption.status || "inprogress", generated: caption.generated === true, label: caption.label || "English (auto-generated)" };
  } catch (error) {
    return { language: "en", status: "unavailable", error: error instanceof Error ? error.message : "Caption service unavailable." };
  }
}
async function uploadStatus(request, env, auth, jobId) {
  // This route is protected by requireContentTeam. Status reads use the
  // authenticated team session and the upload-job RLS policy; active upload
  // part/cancel operations continue to enforce uploader ownership.
  const jobRes = await sb(env, "/rest/v1/novex_upload_jobs?select=id,status,video_asset_id,provider_upload_id,error_message,created_at,updated_at,requested_by&id=eq." + jobId, {}, auth.token);
  if (!jobRes?.ok) return json({ error: "Unable to load upload status." }, 502);
  const job = (await jobRes.json())[0];
  if (!job) return json({ error: "Upload job not found. This recovery record may have expired or been removed. Start a new upload only after checking whether its episode already has a ready video." }, 404);
  if (job.status === "uploading" && job.requested_by !== auth.user.id) {
    return json({ error: "This upload is still owned by another team member. Ask the original uploader to resume it, or cancel it from that account." }, 403);
  }
  const assetRes = await sb(env, "/rest/v1/video_assets?select=provider,provider_video_id,provider_object_key,file_size_bytes,processing_status&id=eq." + job.video_asset_id, {}, auth.token);
  if (!assetRes?.ok) return json({ error: "Unable to load the uploaded asset record." }, 502);
  const asset = (await assetRes.json())[0];
  if (asset?.provider === "cloudflare_r2") {
    const object = asset.provider_object_key && env.NOVEX_MEDIA ? await env.NOVEX_MEDIA.head(asset.provider_object_key) : null;
    const verified = Boolean(object && Number(object.size) === Number(asset.file_size_bytes));
    if (verified) {
      return json({job:{id:job.id,status:job.status==="completed"?"completed":job.status,error_message:job.error_message,created_at:job.created_at,updated_at:job.updated_at},video:{ready_to_stream:true,processing_state:"ready",file_size_bytes:object.size,quality:"original",adaptive_streaming:false,original_fallback:false}});
    }
    if (job.status === "completed") return json({job,video:{ready_to_stream:false,processing_state:"error",quality:null,adaptive_streaming:false},message:"The R2 object is missing or its size does not match the saved upload."},502);
    return json({job,video:{ready_to_stream:false,processing_state:"uploading",quality:null,adaptive_streaming:false}});
  }
  if (!job.provider_upload_id || !env.CLOUDFLARE_STREAM_API_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID) return json({job});
  const videoRes = await fetch("https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID) + "/stream/" + encodeURIComponent(job.provider_upload_id), {headers:{Authorization:"Bearer "+env.CLOUDFLARE_STREAM_API_TOKEN}});
  if (!videoRes.ok) return json({job,message:"Stream status is temporarily unavailable"},502);
  const payload=await videoRes.json(),video=payload?.result;
  if(!payload?.success||!video)return json({job,message:"Stream did not return video details"},502);
  const failed=video.status?.state==="error",ready=video.readyToStream===true;
  const assetInfoRes=await sb(env,"/rest/v1/video_assets?select=title_id,episode_id,asset_kind,provider,provider_object_key&id=eq."+job.video_asset_id,{},auth.token);
  if(!assetInfoRes?.ok)return json({error:"Unable to load the uploaded asset record."},502);
  const assetInfo=(await assetInfoRes.json())[0],hasR2Fallback=assetInfo?.provider==="cloudflare_r2"&&Boolean(assetInfo.provider_object_key);
  return json({job:{id:job.id,status:failed?(hasR2Fallback?"completed":"failed"):(ready?"completed":"processing"),error_message:failed?(hasR2Fallback?"Adaptive encoding failed; original MP4 remains available.":(video.status?.errorReasonText||"Stream processing failed")):null},video:{ready_to_stream:ready||hasR2Fallback,processing_state:video.status?.state||"unknown",duration_seconds:video.duration||null,thumbnail:video.thumbnail||null,adaptive_streaming:ready,original_fallback:hasR2Fallback}});
}

async function cleanupExpiredUploads(env) {
  if (!env.SUPABASE_SECRET_KEY) {
    console.error(JSON.stringify({ event: "upload_cleanup_skipped", reason: "supabase_secret_missing" }));
    return;
  }
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const params = new URLSearchParams({
    select: "id,status,video_asset_id,provider_upload_id,updated_at",
    updated_at: "lt." + cutoff,
    status: "in.(failed,cancelled,requested,authorized,uploading,processing)",
    order: "updated_at.asc",
    limit: "100"
  });
  const jobsRes = await serviceSb(env, "/rest/v1/novex_upload_jobs?" + params.toString());
  if (!jobsRes?.ok) {
    console.error(JSON.stringify({ event: "upload_cleanup_list_failed", status: jobsRes?.status || 0 }));
    return;
  }
  const jobs = await jobsRes.json();
  let deleted = 0, skippedReady = 0, failed = 0;
  for (const job of jobs) {
    try {
      if (!job.video_asset_id) {
        const orphan = await serviceSb(env, "/rest/v1/novex_upload_jobs?id=eq." + job.id, { method: "DELETE", headers: { Prefer: "return=minimal" } });
        if (!orphan?.ok) throw new Error("orphan_job_delete_failed");
        deleted++;
        continue;
      }
      const assetRes = await serviceSb(env, "/rest/v1/video_assets?select=id,provider,provider_video_id,provider_object_key,file_size_bytes,processing_status&id=eq." + job.video_asset_id);
      if (!assetRes?.ok) throw new Error("asset_lookup_failed");
      const asset = (await assetRes.json())[0];
      if (!asset) {
        const orphan = await serviceSb(env, "/rest/v1/novex_upload_jobs?id=eq." + job.id, { method: "DELETE", headers: { Prefer: "return=minimal" } });
        if (!orphan?.ok) throw new Error("orphan_job_delete_failed");
        deleted++;
        continue;
      }
      let verifiedR2Object = false;
      if (asset.provider === "cloudflare_r2" && asset.provider_object_key && env.NOVEX_MEDIA) {
        const head = await env.NOVEX_MEDIA.head(asset.provider_object_key);
        verifiedR2Object = Boolean(head && Number(head.size) === Number(asset.file_size_bytes));
      }
      if (asset.processing_status === "ready" || verifiedR2Object) {
        skippedReady++;
        continue;
      }
      if (asset.provider === "cloudflare_r2" && asset.provider_object_key) {
        if (!env.NOVEX_MEDIA) throw new Error("r2_binding_missing");
        if (job.status === "uploading" && job.provider_upload_id) {
          await env.NOVEX_MEDIA.resumeMultipartUpload(asset.provider_object_key, job.provider_upload_id).abort();
        }
        await env.NOVEX_MEDIA.delete(asset.provider_object_key);
      }
      const streamId = asset.provider_video_id || (asset.provider === "cloudflare_stream" ? job.provider_upload_id : null);
      if (streamId) {
        if (!env.CLOUDFLARE_STREAM_API_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID) throw new Error("stream_delete_not_configured");
        const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" +
          encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID) + "/stream/" + encodeURIComponent(streamId), {
          method: "DELETE",
          headers: { Authorization: "Bearer " + env.CLOUDFLARE_STREAM_API_TOKEN }
        });
        if (response.status !== 404) {
          const payload = await response.json().catch(() => ({}));
          if (!response.ok || payload?.success === false) throw new Error("stream_object_delete_failed");
        }
      }
      const relatedJobs = await serviceSb(env, "/rest/v1/novex_upload_jobs?video_asset_id=eq." + asset.id, {
        method: "DELETE", headers: { Prefer: "return=minimal" }
      });
      if (!relatedJobs?.ok) throw new Error("upload_job_rows_delete_failed");
      const assetDelete = await serviceSb(env, "/rest/v1/video_assets?id=eq." + asset.id, {
        method: "DELETE", headers: { Prefer: "return=minimal" }
      });
      if (!assetDelete?.ok) throw new Error("video_asset_delete_failed");
      deleted++;
    } catch (error) {
      failed++;
      console.error(JSON.stringify({ event: "upload_cleanup_item_failed", job_id: job.id, error: error?.message || "unknown" }));
    }
  }
  console.log(JSON.stringify({ event: "upload_cleanup_finished", cutoff, examined: jobs.length, deleted, skipped_ready: skippedReady, failed }));
}

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(cleanupExpiredUploads(env));
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") {
      if (origin && !originAllowed(origin)) return json({ error: "Origin not allowed" }, 403);
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (origin && !originAllowed(origin)) return json({ error: "Origin not allowed" }, 403);
    try {
      if (url.pathname === "/health" && request.method === "GET") {
        return cors(json({
          service: "Novex Stream Media API",
          status: "ok",
          stream_configured: Boolean(env.CLOUDFLARE_STREAM_API_TOKEN && env.CLOUDFLARE_ACCOUNT_ID),
          analytics_configured: Boolean(env.SUPABASE_SECRET_KEY)
        }), origin);
      }
      const artworkMatch = url.pathname.match(/^\/v1\/artwork\/([0-9a-f-]{36})\/(poster|backdrop)$/i);
      if (artworkMatch && request.method === "GET") {
        return cors(await serveTitleArtwork(env, artworkMatch[1], artworkMatch[2].toLowerCase()), origin);
      }
      if (url.pathname === "/v1/admin/artwork" && request.method === "POST") {
        const access = await requireContentTeam(request, env);
        if (access.error) return cors(access.error, origin);
        return cors(await uploadTitleArtwork(request, env, access.auth), origin);
      }
      if (url.pathname === "/v1/downloads/prepare" && request.method === "POST") {
        const auth = await session(request, env);
        if (!auth) return cors(json({ error: "Authentication required" }, 401), origin);
        return cors(await prepareMovieDownload(request, env, auth), origin);
      }
      if (url.pathname === "/v1/downloads/history" && request.method === "GET") {
        const auth = await session(request, env);
        if (!auth) return cors(json({ error: "Authentication required" }, 401), origin);
        return cors(await viewerDownloadHistory(env, auth), origin);
      }
      if (url.pathname === "/v1/admin/downloads" && request.method === "GET") {
        const access = await requireAdmin(request, env);
        if (access.error) return cors(access.error, origin);
        return cors(await adminDownloadSummary(env, access.auth), origin);
      }
      if (url.pathname === "/v1/playback/token" && request.method === "POST") {
        const auth = await session(request, env);
        if (!auth) return cors(json({ error: "Authentication required" }, 401), origin);
        return cors(await createPlaybackToken(request, env, auth), origin);
      }
      const deleteTitleMatch = url.pathname.match(/^\/v1\/admin\/(?:titles|movies)\/([0-9a-f-]{36})$/i);
      if (deleteTitleMatch && request.method === "DELETE") {
        const access = await requireAdmin(request, env);
        if (access.error) return cors(access.error, origin);
        return cors(await deleteTitle(env, access.auth, deleteTitleMatch[1]), origin);
      }
      if (url.pathname === "/v1/admin/assets" && request.method === "DELETE") {
        const access = await requireAdmin(request, env); if (access.error) return cors(access.error, origin);
        return cors(await deleteAllVideoAssets(env, access.auth), origin);
      }
      const deleteAssetMatch = url.pathname.match(/^\/v1\/admin\/assets\/([0-9a-f-]{36})$/i);
      if (deleteAssetMatch && request.method === "DELETE") {
        const access = await requireAdmin(request, env); if (access.error) return cors(access.error, origin);
        return cors(await deleteVideoAsset(env, access.auth, deleteAssetMatch[1]), origin);
      }
      if (url.pathname === "/v1/admin/uploads" && request.method === "POST") {
        const access = await requireContentTeam(request, env);
        if (access.error) return cors(access.error, origin);
        return cors(await createUpload(request, env, access.auth), origin);
      }
      const tusMatch = url.pathname.match(/^\/v1\/admin\/uploads\/([0-9a-f-]{36})\/tus$/i);
      if (tusMatch && request.method === "POST") {
        const access = await requireContentTeam(request, env);
        if (access.error) return cors(access.error, origin);
        return cors(await provisionTus(request, env, access.auth, tusMatch[1]), origin);
      }
      const r2Init = url.pathname.match(/^\/v1\/admin\/uploads\/([0-9a-f-]{36})\/r2$/i);
      if (r2Init && request.method === "POST") { const access = await requireContentTeam(request, env); if (access.error) return cors(access.error, origin); return cors(await provisionR2(request, env, access.auth, r2Init[1]), origin); }
      const r2Cancel = url.pathname.match(/^\/v1\/admin\/uploads\/([0-9a-f-]{36})\/r2\/cancel$/i);
      if (r2Cancel && request.method === "DELETE") { const access = await requireContentTeam(request, env); if (access.error) return cors(access.error, origin); return cors(await cancelR2Upload(env, access.auth, r2Cancel[1]), origin); }
      const r2Part = url.pathname.match(/^\/v1\/admin\/uploads\/([0-9a-f-]{36})\/r2\/part$/i);
      if (r2Part && request.method === "PUT") { const access = await requireContentTeam(request, env); if (access.error) return cors(access.error, origin); return cors(await putR2Part(request, env, access.auth, r2Part[1]), origin); }
      const r2Complete = url.pathname.match(/^\/v1\/admin\/uploads\/([0-9a-f-]{36})\/r2\/complete$/i);
      if (r2Complete && request.method === "POST") { const access = await requireContentTeam(request, env); if (access.error) return cors(access.error, origin); return cors(await completeR2(request, env, access.auth, r2Complete[1]), origin); }
      const r2Media = url.pathname.match(/^\/v1\/media\/([0-9a-f-]{36})$/i);
      if (r2Media && ["GET","HEAD"].includes(request.method)) return cors(await serveR2(request, env, r2Media[1]), origin);
      const statusMatch = url.pathname.match(/^\/v1\/admin\/uploads\/([0-9a-f-]{36})$/i);
      if (statusMatch && request.method === "GET") {
        const access = await requireContentTeam(request, env);
        if (access.error) return cors(access.error, origin);
        return cors(await uploadStatus(request, env, access.auth, statusMatch[1]), origin);
      }
      return cors(json({ error: "Not found" }, 404), origin);
    } catch (error) {
      console.error(JSON.stringify({
        event: "media_api_request_failed",
        path: url.pathname,
        error: error instanceof Error ? error.message : "unknown"
      }));
      return cors(json({ error: "Internal server error" }, 500), origin);
    }
  }
};
