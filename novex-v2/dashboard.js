import{createClient}from"https://esm.sh/@supabase/supabase-js@2.89.0";import{SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY}from"./auth/config.js";const API="https://novex-stream-api.novextech77.workers.dev";const MEDIA_API="https://novex-stream-media-api.novextech77.workers.dev";const supabase=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});const $=id=>document.getElementById(id);let session=null,catalog=[],view="home",filter="all",watchlist=[],favorites=[],progress=[],ratingSummaries={},myRatings={};$("year").textContent=new Date().getFullYear();function toast(s){$("toast").textContent=s;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2500)}async function api(path){const r=await fetch(API+path,{headers:{Authorization:"Bearer "+session.access_token}});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||"API request failed");return d}function render(){let list=catalog.filter(x=>filter==="all"||(x.content_type||"movie")===filter);const q=$("search").value.trim().toLowerCase();if(q)list=list.filter(x=>[x.title,x.description,x.genre,x.content_type].filter(Boolean).join(" ").toLowerCase().includes(q));if(view==="watchlist")list=list.filter(x=>watchlist.includes(x.id));if(view==="favorites")list=list.filter(x=>favorites.includes(x.id));if(view==="continue")list=list.filter(x=>progress.includes(x.id));$("grid").innerHTML="";$("heading").textContent=view==="watchlist"?"My watchlist":view==="favorites"?"Your favourites":view==="continue"?"Continue watching":filter==="all"?"Explore the catalogue":filter[0].toUpperCase()+filter.slice(1);$("empty").hidden=list.length>0;$("emptyTitle").textContent=view==="watchlist"?"Your watchlist is waiting.":view==="favorites"?"Save the stories you love.":view==="continue"?"Nothing to continue just yet.":"Your next favourite is on its way.";$("emptyText").textContent=view==="watchlist"?"Add titles to your watchlist and they will appear here.":view==="favorites"?"Mark titles as favourites and find them here.":view==="continue"?"Your viewing progress will appear here after you start watching.":"There are no published titles in this section yet. Check back as the Novex team adds licensed content.";for(const item of list){const c=document.createElement("article");c.className="card";const p=document.createElement("div");p.className="poster";const posterPath=String(item.tmdb_poster_path||"");if(/^\/[A-Za-z0-9_./-]+$/.test(posterPath)){p.style.backgroundImage=`url("https://image.tmdb.org/t/p/w500${posterPath}")`;p.style.backgroundSize="cover";p.style.backgroundPosition="center";p.setAttribute("role","img");p.setAttribute("aria-label",(item.title||"Title")+" poster")}else{p.textContent=(item.title||"N").slice(0,1).toUpperCase();}const t=document.createElement("div");t.className="title";t.textContent=item.title||"Untitled";const m=document.createElement("div");m.className="meta";m.textContent=[item.release_year,item.content_type,item.is_limited_time_free?"Limited-Time Free":item.is_premium?"Premium":"Free"].filter(Boolean).join(" · ");c.append(p,t,m);if(item.is_limited_time_free){const promo=document.createElement("span");promo.className="limited-free-badge";promo.textContent=item.limited_time_free_label||"LIMITED-TIME FREE";c.append(promo)}if(item.content_type==="movie"){const summary=ratingSummaries[item.id]||{};const rating=document.createElement("div");rating.className="rating-summary";rating.textContent="★ "+(Number(summary.average_rating||0).toFixed(1))+" · "+(summary.rating_count||0)+" ratings";const controls=document.createElement("div");controls.className="rating-controls";const current=Number(myRatings[item.id]||0);for(let n=1;n<=5;n++){const b=document.createElement("button");b.type="button";b.className="star"+(n<=current?" selected":"");b.textContent="★";b.setAttribute("aria-label","Rate "+n+" out of 5");b.title="Rate "+n+" out of 5";b.addEventListener("click",()=>saveRating(item.id,n,b));controls.append(b)}c.append(rating,controls)}const watch=document.createElement("button");watch.type="button";watch.className="watch-now";watch.textContent=item.content_type==="movie"?"▶ Watch movie":"▶ Choose episode";watch.addEventListener("click",()=>openPlayer(item));c.append(watch);$("grid").append(c)}}async function saveRating(titleId,rating,button){button.disabled=true;try{const{error}=await supabase.from("title_ratings").upsert({title_id:titleId,user_id:session.user.id,rating},{onConflict:"title_id,user_id"});if(error)throw error;myRatings[titleId]=rating;const{data,error:readError}=await supabase.from("title_rating_summary").select("title_id,average_rating,rating_count").eq("title_id",titleId).maybeSingle();if(readError)throw readError;if(data)ratingSummaries[titleId]=data;render();toast("Your rating has been saved.");}catch(e){toast("Rating could not be saved: "+e.message);}finally{button.disabled=false}}async function loadRatings(){const ids=catalog.filter(x=>x.content_type==="movie").map(x=>x.id);if(!ids.length)return;const a=await supabase.from("title_rating_summary").select("title_id,average_rating,rating_count").in("title_id",ids);if(!a.error)(a.data||[]).forEach(x=>ratingSummaries[x.title_id]=x);const b=await supabase.from("title_ratings").select("title_id,rating").eq("user_id",session.user.id).in("title_id",ids);if(!b.error)(b.data||[]).forEach(x=>myRatings[x.title_id]=x.rating)}let activeHls=null,activeTitle=null,heartbeatTimer=null,activeAnalyticsSession=null,analyticsSequence=0,analyticsAccessToken=null;
function clearVideo(){
 const video=$("watchVideo");
 video.pause();
 if(activeHls){activeHls.destroy();activeHls=null}
 video.removeAttribute("src");
 video.load();
}
async function requestPlayback(item,episodeId=null){
 if(heartbeatTimer){clearInterval(heartbeatTimer);heartbeatTimer=null}activeAnalyticsSession=null;analyticsAccessToken=null;
 clearVideo();
 $("watchStatus").textContent="Checking your access and preparing a secure stream…";
 const{data,error}=await supabase.auth.getSession();
 if(error||!data.session)throw Error("Your session expired. Sign in again.");
 const clientSessionKey=crypto.randomUUID();
 const response=await fetch(MEDIA_API+"/v1/playback/token",{
  method:"POST",
  headers:{Authorization:"Bearer "+data.session.access_token,"Content-Type":"application/json"},
  body:JSON.stringify({title_id:item.id,episode_id:episodeId,client_session_key:clientSessionKey})
 });
 const payload=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(payload.error||"Secure playback could not be started.");
 activeAnalyticsSession=payload.analytics_session_id||null;analyticsAccessToken=data.session.access_token;analyticsSequence=0;
 const video=$("watchVideo"),manifest=payload.playback?.hls;
 if(!manifest)throw Error("The secure stream did not return an HLS manifest.");
 $("watchStatus").textContent="Secure stream ready. Loading adaptive video…";
 if(video.canPlayType("application/vnd.apple.mpegurl")){
  video.src=manifest;
 }else{
  const Hls=(await import("https://esm.sh/hls.js@1.6.13")).default;
  if(!Hls.isSupported())throw Error("This browser does not support HLS playback. Try an updated Chrome, Firefox or Safari browser.");
  activeHls=new Hls({enableWorker:true,capLevelToPlayerSize:true});
  activeHls.loadSource(manifest);
  activeHls.attachMedia(video);
  activeHls.on(Hls.Events.ERROR,(_event,data)=>{
   if(data.fatal)$("watchStatus").textContent="Stream playback error. Please close the player and try again.";
  });
 }
 video.onloadedmetadata=()=>{$("watchStatus").textContent=activeAnalyticsSession?"Secure adaptive playback ready. Viewer analytics is active.":"Secure adaptive playback ready. Analytics session tracking is awaiting media-worker secret setup."};
 video.onplay=()=>{if(activeAnalyticsSession&&!heartbeatTimer){heartbeatTimer=setInterval(async()=>{if(video.paused||!activeAnalyticsSession)return;analyticsSequence++;try{const hb=await fetch("https://novex-stream-analytics-api.novextech77.workers.dev/v1/playback/sessions/"+activeAnalyticsSession+"/heartbeat",{method:"POST",headers:{Authorization:"Bearer "+analyticsAccessToken,"Content-Type":"application/json"},body:JSON.stringify({sequence_no:analyticsSequence})});if(!hb.ok&&hb.status!==429)console.warn("Novex analytics heartbeat rejected",hb.status)}catch(error){console.warn("Novex analytics heartbeat failed",error)}},15000)}};
 video.onerror=()=>{$("watchStatus").textContent="The video could not be loaded. Check your connection and try again."};
}
async function openPlayer(item){
 activeTitle=item;
 $("watchTitle").textContent=item.title||"Now playing";
 $("watchDialog").showModal();
 $("episodeControls").hidden=true;
 $("watchStatus").textContent="Preparing playback…";
 clearVideo();
 if(["series","anime"].includes(item.content_type)){
  $("episodeControls").hidden=false;
  $("watchStatus").textContent="Loading available episodes…";
  try{
   const seasons=await supabase.from("seasons").select("id,season_number,name").eq("title_id",item.id).order("season_number");
   if(seasons.error)throw seasons.error;
   const ids=(seasons.data||[]).map(x=>x.id);
   if(!ids.length)throw Error("No seasons or episodes have been added yet.");
   const episodes=await supabase.from("episodes").select("id,season_id,episode_number,title").in("season_id",ids).order("episode_number");
   if(episodes.error)throw episodes.error;
   const select=$("watchEpisode");select.replaceChildren();
   const seasonMap=new Map((seasons.data||[]).map(x=>[x.id,x]));
   for(const episode of episodes.data||[]){
    const season=seasonMap.get(episode.season_id);
    const option=document.createElement("option");
    option.value=episode.id;
    option.textContent="S"+String(season?.season_number||1).padStart(2,"0")+" E"+String(episode.episode_number).padStart(2,"0")+" · "+episode.title;
    select.append(option);
   }
   if(!select.options.length)throw Error("No episodes have been added yet.");
   $("watchStatus").textContent="Choose an episode, then press Play episode.";
  }catch(error){$("watchStatus").textContent=error.message}
 }else{
  try{await requestPlayback(item)}catch(error){$("watchStatus").textContent=error.message}
 }
}
$("playSelectedEpisode").addEventListener("click",async()=>{
 const episodeId=$("watchEpisode").value;
 if(!activeTitle||!episodeId)return;
 try{await requestPlayback(activeTitle,episodeId)}catch(error){$("watchStatus").textContent=error.message}
});
$("closeWatch").addEventListener("click",()=>$("watchDialog").close());
$("watchDialog").addEventListener("close",()=>{if(heartbeatTimer){clearInterval(heartbeatTimer);heartbeatTimer=null}activeAnalyticsSession=null;analyticsAccessToken=null;clearVideo();activeTitle=null});
async function start(){const{data,error}=await supabase.auth.getSession();if(error||!data.session){location.replace("./auth/");return}session=data.session;$("avatar").textContent=(session.user.email||"N").slice(0,1).toUpperCase();try{const data=await api("/v1/catalog");catalog=Array.isArray(data)?data:[];try{const now=new Date().toISOString();const offers=await supabase.from("limited_time_free_offers").select("title_id,label,ends_at").eq("enabled",true).lte("starts_at",now).gt("ends_at",now);if(offers.error)throw offers.error;const byTitle=new Map((offers.data||[]).map(o=>[o.title_id,o]));catalog=catalog.map(t=>{const offer=byTitle.get(t.id);return {...t,is_limited_time_free:Boolean(offer),limited_time_free_label:offer?.label||null,limited_time_free_ends_at:offer?.ends_at||null}})}catch(offerError){console.warn("Limited-time offer status unavailable",offerError)}await loadRatings();$("status").textContent=catalog.length?"Showing "+catalog.length+" published titles":""}catch(e){$("status").textContent="Catalogue connection failed. Please refresh to try again.";toast(e.message)}try{const [w,f,p]=await Promise.all([api("/v1/watchlist"),api("/v1/favorites"),api("/v1/progress")]);watchlist=w.map(x=>x.title_id).filter(Boolean);favorites=f.map(x=>x.title_id).filter(Boolean);progress=p.filter(x=>!x.completed&&x.position_seconds>0).map(x=>x.title_id).filter(Boolean)}catch(e){console.warn(e)}render();supabase.auth.onAuthStateChange((_event,next)=>{session=next;if(!next)location.replace("./auth/")})}function setView(v,f="all"){view=v;filter=f;document.querySelectorAll(".nav").forEach(b=>b.classList.toggle("active",b.dataset.view===v||(b.dataset.filter===f&&f!=="all")));document.querySelectorAll(".filter").forEach(b=>b.classList.toggle("active",b.dataset.filter===f));$("crumb").textContent=v==="home"?(f==="all"?"HOME":f.toUpperCase()):v.toUpperCase();$("sidebar").classList.remove("open");render()}document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>setView(b.dataset.view)));document.querySelectorAll("[data-filter]").forEach(b=>b.addEventListener("click",()=>setView("home",b.dataset.filter)));$("search").addEventListener("input",render);$("explore").addEventListener("click",()=>$("catalogue").scrollIntoView({behavior:"smooth"}));$("menu").addEventListener("click",()=>$("sidebar").classList.toggle("open"));$("account").addEventListener("click",()=>toast(session?.user?.email||"Novex account"));$("signout").addEventListener("click",async()=>{await supabase.auth.signOut();location.href="./auth/"});start();