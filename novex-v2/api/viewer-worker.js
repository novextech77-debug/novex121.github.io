const corsHeaders = (origin) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Authorization,Content-Type",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin"
});
const allowedOrigins = new Set(["https://novex-stream.pages.dev","https://novex-stream-2.pages.dev","https://novextech77-debug.github.io","http://localhost:5173","http://localhost:3000"]);
const isAllowedOrigin = origin => allowedOrigins.has(origin) || /^https:\/\/[a-z0-9-]+\.novex-stream-2\.pages\.dev$/i.test(origin);
const json = (data,status=200,headers={}) => new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8",...headers}});
const isUuid = value => typeof value==="string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
async function supabaseRequest(env,path,options={},token) {
 const headers=new Headers(options.headers||{});
 headers.set("apikey",env.SUPABASE_PUBLISHABLE_KEY);
 if(token) headers.set("Authorization","Bearer "+token);
 if(options.body&&!headers.has("Content-Type")) headers.set("Content-Type","application/json");
 return fetch(env.SUPABASE_URL+path,{...options,headers});
}
async function authenticatedUser(request,env) {
 const authorization=request.headers.get("Authorization")||"";
 if(!authorization.startsWith("Bearer ")) return null;
 const token=authorization.slice(7);
 if(!token||token.length>8192) return null;
 const response=await supabaseRequest(env,"/auth/v1/user",{method:"GET"},token);
 if(!response.ok) return null;
 const user=await response.json();
 return user&&isUuid(user.id)?{user,token}:null;
}
function corsResponse(response,origin) {
 const headers=new Headers(response.headers);
 for(const [key,value] of Object.entries(corsHeaders(origin))) headers.set(key,value);
 return new Response(response.body,{status:response.status,headers});
}
function validatePassword(password) {
 if(typeof password!=="string"||password.length>256) return "Password must be 12–128 characters.";
 const length=Array.from(password).length;
 if(length<12||length>128) return "Use a password between 12 and 128 characters.";
 if(!/[a-z]/.test(password)||!/[A-Z]/.test(password)||!/[0-9]/.test(password)||!/[^A-Za-z0-9]/.test(password)) return "Use uppercase and lowercase letters, a number, and a symbol.";
 return null;
}
async function checkPwnedPassword(password) {
 const bytes=await crypto.subtle.digest("SHA-1",new TextEncoder().encode(password));
 const hash=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();
 const response=await fetch("https://api.pwnedpasswords.com/range/"+hash.slice(0,5),{
  headers:{"Add-Padding":"true","User-Agent":"NovexStream-Password-Check/2.0"},
  cf:{cacheTtl:3600,cacheEverything:true}
 });
 if(!response.ok) throw new Error("Password breach lookup unavailable");
 const suffix=hash.slice(5);
 for(const row of (await response.text()).split(/\r?\n/)) {
  const [candidate,count]=row.trim().split(":");
  if(candidate&&candidate.toUpperCase()===suffix) return {breached:true,count:Number(count)||0};
 }
 return {breached:false,count:0};
}
async function enforcePasswordPolicy(password) {
 const error=validatePassword(password);
 if(error) return {ok:false,status:400,error};
 try {
  const result=await checkPwnedPassword(password);
  if(result.breached) return {ok:false,status:422,error:"This password appears in known data breaches. Choose a different password."};
  return {ok:true};
 } catch {
  return {ok:false,status:503,error:"Password safety check is temporarily unavailable. Please try again shortly."};
 }
}
async function readSmallJson(request,maxBytes=12000) {
 const declared=Number(request.headers.get("Content-Length")||0);
 if(declared>maxBytes) return {error:"Request too large",status:413};
 const raw=await request.text();
 if(new TextEncoder().encode(raw).length>maxBytes) return {error:"Request too large",status:413};
 try{return {body:JSON.parse(raw)}}catch{return {error:"Invalid JSON body",status:400}}
}
export default {
 async fetch(request,env) {
  const url=new URL(request.url);
  const origin=request.headers.get("Origin")||"";
  const corsOrigin=isAllowedOrigin(origin)?origin:"https://novex-stream.pages.dev";
  if(request.method==="OPTIONS") {
   if(origin&&!isAllowedOrigin(origin)) return json({error:"Origin not allowed"},403);
   return new Response(null,{status:204,headers:corsHeaders(corsOrigin)});
  }
  if(origin&&!isAllowedOrigin(origin)) return json({error:"Origin not allowed"},403);
  try {
   if(url.pathname==="/health"&&request.method==="GET") return corsResponse(json({service:"Novex Stream API",status:"ok",version:"2.0.1",password_screening:"available_via_api"}),corsOrigin);
   if(url.pathname==="/v1/auth/signup"&&request.method==="POST") {
    const parsed=await readSmallJson(request);
    if(parsed.error) return corsResponse(json({error:parsed.error},parsed.status),corsOrigin);
    const {email,password}=parsed.body||{};
    if(typeof email!=="string"||email.length>320||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return corsResponse(json({error:"A valid email address is required."},400),corsOrigin);
    const policy=await enforcePasswordPolicy(password);
    if(!policy.ok) return corsResponse(json({error:policy.error},policy.status),corsOrigin);
    const response=await supabaseRequest(env,"/auth/v1/signup",{method:"POST",body:JSON.stringify({email:email.trim(),password})});
    return corsResponse(new Response(await response.text(),{status:response.status,headers:{"Content-Type":response.headers.get("Content-Type")||"application/json"}}),corsOrigin);
   }
   if(url.pathname==="/v1/auth/update-password"&&request.method==="POST") {
    const session=await authenticatedUser(request,env);
    if(!session) return corsResponse(json({error:"Authentication required"},401),corsOrigin);
    const parsed=await readSmallJson(request);
    if(parsed.error) return corsResponse(json({error:parsed.error},parsed.status),corsOrigin);
    const policy=await enforcePasswordPolicy(parsed.body?.password);
    if(!policy.ok) return corsResponse(json({error:policy.error},policy.status),corsOrigin);
    const response=await supabaseRequest(env,"/auth/v1/user",{method:"PUT",body:JSON.stringify({password:parsed.body.password})},session.token);
    return corsResponse(new Response(await response.text(),{status:response.status,headers:{"Content-Type":response.headers.get("Content-Type")||"application/json"}}),corsOrigin);
   }
   if(url.pathname==="/v1/catalog"&&request.method==="GET") {
    const query=new URLSearchParams({select:"id,title,description,genre,content_type,slug,release_year,runtime_seconds,maturity_rating,original_language,is_premium,is_featured,poster_object_key,backdrop_object_key,tmdb_id,tmdb_media_type,tmdb_poster_path,tmdb_backdrop_path,tmdb_vote_average,published_at",status:"eq.published",order:"published_at.desc"});
    const response=await supabaseRequest(env,"/rest/v1/titles?"+query.toString());
    if(!response.ok) return corsResponse(json({error:"Catalog temporarily unavailable"},502),corsOrigin);
    const titles=await response.json();
    const now=new Date().toISOString();
    const ids=titles.map(t=>t.id);
    let activeOffers=[];
    if(ids.length){
     const offerQuery=new URLSearchParams({select:"title_id,label,starts_at,ends_at",enabled:"eq.true",starts_at:"lte."+now,ends_at:"gt."+now,title_id:"in.("+ids.join(",")+")"});
     const authorization=request.headers.get("Authorization")||"";
     const viewerToken=authorization.startsWith("Bearer ")?authorization.slice(7):undefined;
     const offerResponse=await supabaseRequest(env,"/rest/v1/limited_time_free_offers?"+offerQuery.toString(),{},viewerToken);
     if(offerResponse.ok) activeOffers=await offerResponse.json();
    }
    const offerMap=new Map(activeOffers.map(o=>[o.title_id,o]));
    const catalog=titles.map(t=>{const offer=offerMap.get(t.id);return {...t,is_limited_time_free:Boolean(offer),limited_time_free_label:offer?.label||null,limited_time_free_ends_at:offer?.ends_at||null}});
    return corsResponse(json(catalog,200,{"Cache-Control":"public, max-age=30, s-maxage=30"}),corsOrigin);
   }
   const protectedRoutes=new Set(["/v1/me","/v1/watchlist","/v1/favorites","/v1/progress"]);
   if(protectedRoutes.has(url.pathname)) {
    const session=await authenticatedUser(request,env);
    if(!session) return corsResponse(json({error:"Authentication required"},401),corsOrigin);
    const userId=session.user.id;
    if(url.pathname==="/v1/me"&&request.method==="GET") return corsResponse(json({id:userId,email:session.user.email||null,created_at:session.user.created_at}),corsOrigin);
    const token=session.token;
    if(url.pathname==="/v1/watchlist"||url.pathname==="/v1/favorites") {
     const table=url.pathname.endsWith("watchlist")?"watchlists":"favorites";
     if(request.method==="GET") {
      const q=new URLSearchParams({select:"title_id,created_at,title:titles(id,title,content_type,slug,poster_object_key,is_premium,status)",user_id:"eq."+userId,order:"created_at.desc"});
      const response=await supabaseRequest(env,"/rest/v1/"+table+"?"+q.toString(),{},token);
      return corsResponse(response.ok?new Response(response.body,{status:200,headers:{"Content-Type":"application/json"}}):json({error:"Unable to load saved titles"},502),corsOrigin);
     }
     if(request.method==="POST"||request.method==="DELETE") {
      const parsed=await readSmallJson(request,4096);
      if(parsed.error) return corsResponse(json({error:parsed.error},parsed.status),corsOrigin);
      if(!isUuid(parsed.body?.title_id)) return corsResponse(json({error:"A valid title_id is required"},400),corsOrigin);
      const path="/rest/v1/"+table+(request.method==="DELETE"?"?user_id=eq."+userId+"&title_id=eq."+parsed.body.title_id:"");
      const response=await supabaseRequest(env,path,{method:request.method,headers:request.method==="POST"?{"Prefer":"resolution=ignore-duplicates,return=representation"}:{},body:request.method==="POST"?JSON.stringify({user_id:userId,title_id:parsed.body.title_id}):undefined},token);
      return corsResponse(response.ok?json({success:true}):json({error:"Unable to update saved titles"},502),corsOrigin);
     }
    }
    if(url.pathname==="/v1/progress") {
     if(request.method==="GET") {
      const q=new URLSearchParams({select:"id,title_id,episode_id,position_seconds,duration_seconds,completed,updated_at",user_id:"eq."+userId,order:"updated_at.desc"});
      const response=await supabaseRequest(env,"/rest/v1/watch_progress?"+q.toString(),{},token);
      return corsResponse(response.ok?new Response(response.body,{status:200,headers:{"Content-Type":"application/json"}}):json({error:"Unable to load watch progress"},502),corsOrigin);
     }
     if(request.method==="POST") {
      const parsed=await readSmallJson(request,4096);
      if(parsed.error) return corsResponse(json({error:parsed.error},parsed.status),corsOrigin);
      const body=parsed.body||{};
      if(!isUuid(body.title_id)||(body.episode_id!=null&&!isUuid(body.episode_id))||!Number.isInteger(body.position_seconds)||body.position_seconds<0||(body.duration_seconds!=null&&(!Number.isInteger(body.duration_seconds)||body.duration_seconds<0))) return corsResponse(json({error:"Invalid watch progress payload"},400),corsOrigin);
      const q=new URLSearchParams({on_conflict:"user_id,title_id,episode_id"});
      const response=await supabaseRequest(env,"/rest/v1/watch_progress?"+q.toString(),{method:"POST",headers:{"Prefer":"resolution=merge-duplicates,return=representation"},body:JSON.stringify({user_id:userId,title_id:body.title_id,episode_id:body.episode_id||null,position_seconds:body.position_seconds,duration_seconds:body.duration_seconds??null,completed:body.completed===true,updated_at:new Date().toISOString()})},token);
      return corsResponse(response.ok?json({success:true}):json({error:"Unable to save watch progress"},502),corsOrigin);
     }
    }
    return corsResponse(json({error:"Method not allowed"},405),corsOrigin);
   }
   return corsResponse(json({error:"Not found"},404),corsOrigin);
  } catch(error) {
   console.error(JSON.stringify({message:"request_failed",path:url.pathname,error:error instanceof Error?error.message:"unknown"}));
   return corsResponse(json({error:"Internal server error"},500),corsOrigin);
  }
 }
};