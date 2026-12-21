import{createClient}from"https://esm.sh/@supabase/supabase-js@2.89.0";import{SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY}from"../auth/config.js";const db=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});const MEDIA_API="https://novex-stream-media-api.novextech77.workers.dev";const TMDB_PROXY="https://novex-tmdb-proxy.novextech77.workers.dev/";const MAX_UPLOAD_BYTES=1*1024*1024*1024;const $=x=>document.getElementById(x);let user,titles=[],licenses=[],offers=[],activeUploadJobId=null,ratingRows=[],minimumRatings=5,canDeleteMovies=false,pendingTMDBSeasons=[];function toast(s){$("toast").textContent=s;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2600)}function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}function page(n){document.querySelectorAll(".page").forEach(x=>x.hidden=x.id!==n+"Page");document.querySelectorAll("[data-page]").forEach(x=>x.classList.toggle("active",x.dataset.page===n));$("crumb").textContent=n.toUpperCase();$("pageTitle").textContent=n==="titles"?"Content library":n==="licensing"?"Rights & licensing":n==="offers"?"Limited-Time Free":n==="ratings"?"Ratings & performance":n==="analytics"?"Viewer analytics":"Overview";$("sidebar").classList.remove("open");if(n==="analytics")loadAnalytics();if(n==="offers")renderOffers()}async function load(){const a=await db.from("titles").select("id,title,content_type,status,release_year,created_at,tmdb_id,tmdb_media_type").order("created_at",{ascending:false});if(a.error)throw a.error;const b=await db.from("content_licenses").select("id,title_id,rights_holder,license_type,territory_codes,evidence_reference,status,streaming_allowed,download_allowed,starts_at,ends_at");if(b.error)throw b.error;titles=a.data||[];licenses=b.data||[];const o=await db.from("limited_time_free_offers").select("*").order("starts_at",{ascending:false});if(o.error)throw o.error;offers=o.data||[];const ids=titles.filter(t=>t.content_type==="movie").map(t=>t.id);if(ids.length){const r=await db.from("title_rating_summary").select("title_id,average_rating,rating_count").in("title_id",ids);if(r.error)throw r.error;ratingRows=r.data||[]}else ratingRows=[];render()}function render(){const count=s=>titles.filter(x=>x.status===s).length;$("all").textContent=titles.length;$("published").textContent=count("published");$("drafts").textContent=count("draft");$("pending").textContent=licenses.filter(x=>x.status==="pending").length;const row=x=>"<tr><td><b>"+esc(x.title)+"</b></td><td>"+esc(x.content_type)+"</td><td><span class='pill "+esc(x.status)+"'>"+esc(x.status)+"</span></td><td>"+esc(x.release_year||"—")+"</td></tr>";$("recent").innerHTML=titles.length?"<table><thead><tr><th>TITLE</th><th>TYPE</th><th>STATUS</th><th>YEAR</th></tr></thead><tbody>"+titles.slice(0,6).map(row).join("")+"</tbody></table>":"<p class='muted'>No titles yet. Add your first content record.</p>";renderTitles();renderLicenses();renderMediaUpload();renderEpisodeManager();renderRatingQueues();renderOffers()}function lusakaDate(value){return new Intl.DateTimeFormat("en-ZM",{timeZone:"Africa/Lusaka",dateStyle:"medium",timeStyle:"short"}).format(new Date(value))}
function renderOffers(){const select=$("offerTitle");if(!select)return;const published=titles.filter(t=>t.status==="published");select.innerHTML=published.length?published.map(t=>"<option value='"+esc(t.id)+"'>"+esc(t.title)+" · "+esc(t.content_type)+"</option>").join(""):"<option value=''>No published titles available</option>";$("offerSave").disabled=!published.length;const now=Date.now();const table=offers.length?"<table><thead><tr><th>TITLE</th><th>OFFER WINDOW (LUSAKA)</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>"+offers.map(o=>{const t=titles.find(x=>x.id===o.title_id);const start=new Date(o.starts_at).getTime(),end=new Date(o.ends_at).getTime();const state=!o.enabled?"Paused":now<start?"Scheduled":now<end?"Live":"Expired";return "<tr><td><b>"+esc(t?.title||"Unknown title")+"</b><div class='muted'>"+esc(o.label)+"</div></td><td>"+esc(lusakaDate(o.starts_at))+"<br>to "+esc(lusakaDate(o.ends_at))+"</td><td><span class='pill "+(state==="Live"?"published":state==="Expired"?"unpublished":"draft")+"'>"+state+"</span></td><td><button class='outline offer-toggle' data-id='"+esc(o.id)+"' data-enabled='"+String(o.enabled)+"'>"+(o.enabled?"Pause":"Enable")+"</button></td></tr>"}).join("")+"</tbody></table>":"<p class='muted'>No limited-time offers have been scheduled yet.</p>";$("offersTable").innerHTML=table;document.querySelectorAll(".offer-toggle").forEach(b=>b.addEventListener("click",async()=>{b.disabled=true;const next=b.dataset.enabled!=="true";const result=await db.from("limited_time_free_offers").update({enabled:next}).eq("id",b.dataset.id);if(result.error){toast("Offer update failed: "+result.error.message);b.disabled=false;return}toast(next?"Offer enabled.":"Offer paused.");await load()}))}function renderRatingQueues(){const min=Math.max(1,Number($("minimumRatings")?.value||5));minimumRatings=min;const rows=ratingRows.map(r=>({...r,title:titles.find(t=>t.id===r.title_id)})).filter(r=>r.title&&r.title.content_type==="movie"&&Number(r.rating_count)>=min);const sort=(a,b)=>Number(b.average_rating)-Number(a.average_rating);const high=[...rows].sort(sort).slice(0,10),low=[...rows].sort((a,b)=>Number(a.average_rating)-Number(b.average_rating)).slice(0,10);const table=list=>list.length?"<table><thead><tr><th>MOVIE</th><th>AVERAGE</th><th>RATINGS</th><th>STATUS</th></tr></thead><tbody>"+list.map(r=>"<tr><td><b>"+esc(r.title.title)+"</b></td><td>★ "+Number(r.average_rating).toFixed(2)+"/5</td><td>"+Number(r.rating_count)+"</td><td>"+esc(r.title.status)+"</td></tr>").join("")+"</tbody></table>":"<p class='muted'>No movies meet the minimum rating count yet.</p>";$("highestRated").innerHTML=table(high);$("lowestRated").innerHTML=table(low);$("ratingThresholdLabel").textContent="Only movies with at least "+min+" ratings are ranked."}async function loadAnalytics(){const target=$("analyticsTable");if(!target)return;target.textContent="Loading private analytics…";const{data,error}=await db.auth.getSession();if(error||!data.session){target.textContent="Your session expired. Sign in again.";return}const window=$("analyticsWindow").value;try{const response=await fetch("https://novex-stream-analytics-api.novextech77.workers.dev/v1/admin/analytics?window="+encodeURIComponent(window),{headers:{Authorization:"Bearer "+data.session.access_token}});const payload=await response.json().catch(()=>({}));if(!response.ok)throw Error(payload.error||"Analytics request failed.");const items=payload.items||[];const titleMap=new Map(titles.map(t=>[t.id,t]));const episodeIds=items.map(x=>x.episode_id).filter(Boolean);let episodeMap=new Map();if(episodeIds.length){const e=await db.from("episodes").select("id,title,episode_number").in("id",[...new Set(episodeIds)]);if(!e.error)episodeMap=new Map((e.data||[]).map(x=>[x.id,x]))}const fmt=n=>Number(n||0).toLocaleString();const hours=n=>{const v=Number(n||0);return Math.floor(v/3600)+"h "+Math.floor(v%3600/60)+"m"};const total=items.reduce((a,x)=>({starts:a.starts+x.play_starts,completed:a.completed+x.completed_views,seconds:a.seconds+x.watch_seconds}),{starts:0,completed:0,seconds:0});const unique=new Set();/* unique viewers are intentionally scoped to each title/episode and are not summed across rows */$("analyticsStarts").textContent=fmt(total.starts);$("analyticsUnique").textContent=fmt(payload.unique_viewers_total);$("analyticsCompleted").textContent=fmt(total.completed);$("analyticsWatchTime").textContent=hours(total.seconds);$("analyticsTable").innerHTML=items.length?"<table><thead><tr><th>CONTENT</th><th>PLAY STARTS</th><th>UNIQUE VIEWERS</th><th>COMPLETED</th><th>WATCH TIME</th></tr></thead><tbody>"+items.map(x=>{const t=titleMap.get(x.title_id),ep=x.episode_id?episodeMap.get(x.episode_id):null;const label=(t?.title||"Unknown title")+(ep?" — E"+ep.episode_number+" "+(ep.title||""):"");return "<tr><td><b>"+esc(label)+"</b><div class='muted'>"+esc(t?.content_type||"")+"</div></td><td>"+fmt(x.play_starts)+"</td><td>"+fmt(x.unique_viewers)+"</td><td>"+fmt(x.completed_views)+"</td><td>"+hours(x.watch_seconds)+"</td></tr>"}).join("")+"</tbody></table>":"<p class='muted'>No validated playback sessions in this time window yet.</p>"}catch(e){target.textContent=e.message}}function renderTitles(){const q=$("search").value.toLowerCase(),list=titles.filter(x=>x.title.toLowerCase().includes(q));$("titlesTable").innerHTML=list.length?"<table><thead><tr><th>TITLE</th><th>TYPE</th><th>STATUS</th><th>YEAR</th><th>RIGHTS</th><th>ACTION</th></tr></thead><tbody>"+list.map(x=>{const l=licenses.find(y=>y.title_id===x.id);const action=x.content_type==="movie"&&canDeleteMovies?"<button class='outline danger delete-movie' data-id='"+esc(x.id)+"' data-title='"+esc(x.title)+"' type='button'>Delete movie</button>":"—";return "<tr><td><b>"+esc(x.title)+"</b></td><td>"+esc(x.content_type)+"</td><td><span class='pill "+esc(x.status)+"'>"+esc(x.status)+"</span></td><td>"+esc(x.release_year||"—")+"</td><td>"+esc(l?.status||"missing")+"</td><td>"+action+"</td></tr>"}).join("")+"</tbody></table>":"<p class='muted'>No titles found.</p>";document.querySelectorAll(".delete-movie").forEach(b=>b.addEventListener("click",()=>deleteMovieFromLibrary(b.dataset.id,b.dataset.title)))}async function deleteMovieFromLibrary(id,title){if(!confirm("Permanently delete '"+title+"'? This removes the movie from Novex, deletes its Cloudflare Stream video files, and cascades related catalogue records such as rights, ratings, watchlists and playback history. This cannot be undone."))return;const{data,error}=await db.auth.getSession();if(error||!data.session)return toast("Your session expired. Sign in again.");const buttons=document.querySelectorAll(".delete-movie");buttons.forEach(b=>b.disabled=true);try{const response=await fetch(MEDIA_API+"/v1/admin/movies/"+encodeURIComponent(id),{method:"DELETE",headers:{Authorization:"Bearer "+data.session.access_token}});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||"Movie deletion failed.");toast("Deleted "+(result.title||title)+".");await load()}catch(error){toast(error.message);buttons.forEach(b=>b.disabled=false)}}function renderLicenses(){$("licenseTable").innerHTML=licenses.length?"<table><thead><tr><th>TITLE</th><th>RIGHTS HOLDER</th><th>TYPE</th><th>TERRITORIES</th><th>DOWNLOADS</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>"+licenses.map(l=>{const t=titles.find(x=>x.id===l.title_id);return "<tr><td>"+esc(t?.title||"Unknown")+"</td><td>"+esc(l.rights_holder)+"</td><td>"+esc(l.license_type)+"</td><td>"+esc((l.territory_codes||[]).join(", "))+"</td><td>"+(l.download_allowed?"Allowed":"Not licensed")+"</td><td><span class='pill "+esc(l.status)+"'>"+esc(l.status)+"</span></td><td>"+((l.status==="pending"||(l.status==="verified"&&t?.status!=="published"))?"<button class='outline verify' data-id='"+l.id+"'>"+(l.status==="pending"?"Review & verify":"Retry publish")+"</button>":"—")+"</td></tr>"}).join("")+"</tbody></table>":"<p class='muted'>No rights records yet.</p>";document.querySelectorAll(".verify").forEach(b=>b.addEventListener("click",()=>verify(b.dataset.id)))}function renderMediaUpload(){
 const select=$("uploadTitle");if(!select)return;
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Lusaka"}).format(new Date());
 const eligible=titles.filter(t=>licenses.some(l=>l.title_id===t.id&&["pending","verified"].includes(l.status)&&l.streaming_allowed&&(!l.starts_at||l.starts_at<=today)&&(!l.ends_at||l.ends_at>=today)));
 const old=select.value;
 select.innerHTML=eligible.length?eligible.map(t=>"<option value='"+esc(t.id)+"'>"+esc(t.title)+" ("+esc(t.content_type)+")</option>").join(""):"<option value=''>No titles with an active creator rights declaration</option>";
 if(eligible.some(t=>t.id===old))select.value=old;
 $("uploadSubmit").disabled=eligible.length===0;
 $("uploadRightsHint").textContent=eligible.length?"Upload a main video for a movie or choose an episode for a series/anime. Publication is blocked until main videos are ready.":"Add a title and submit the creator rights declaration to unlock upload.";
 populateUploadEpisodes();
}
async function renderEpisodeManager(){
 const titleSelect=$("episodeTitle"),seasonSelect=$("seasonSelect");if(!titleSelect||!seasonSelect)return;
 const options=titles.filter(t=>["series","anime"].includes(t.content_type)),previous=titleSelect.value;
 titleSelect.innerHTML=options.length?options.map(t=>"<option value='"+esc(t.id)+"'>"+esc(t.title)+"</option>").join(""):"<option value=''>No series or anime titles yet</option>";
 if(options.some(t=>t.id===previous))titleSelect.value=previous;
 const titleId=titleSelect.value,selectedTitle=options.find(t=>t.id===titleId);
 $("importTMDBEpisodes").disabled=!(selectedTitle?.tmdb_id&&selectedTitle.tmdb_media_type==="tv");
 if(!titleId){seasonSelect.innerHTML="<option value=''>Add a series first</option>";$("episodeList").textContent="Create a series or anime title to manage its episodes.";await populateUploadEpisodes();return}
 const seasons=await db.from("seasons").select("id,season_number,name,description,release_year").eq("title_id",titleId).order("season_number");
 if(seasons.error){$("episodeList").textContent="Could not load seasons: "+seasons.error.message;return}
 const seasonRows=seasons.data||[],oldSeason=seasonSelect.value;
 seasonSelect.innerHTML=seasonRows.length?seasonRows.map(x=>"<option value='"+esc(x.id)+"'>"+(x.season_number===0?"Specials":"Season "+x.season_number)+(x.name?" · "+esc(x.name):"")+"</option>").join(""):"<option value=''>No seasons yet</option>";
 if(seasonRows.some(x=>x.id===oldSeason))seasonSelect.value=oldSeason;
 const seasonId=seasonSelect.value;
 if(!seasonId){
  $("episodeList").innerHTML=seasonRows.length?"<p class='muted'>Choose a season to view its episodes.</p>":"<p class='muted'>Add a season, then add episodes to it.</p>";
  await populateUploadEpisodes();return;
 }
 const selectedSeason=seasonRows.find(x=>x.id===seasonId);
 const episodeResult=seasonRows.length?await db.from("episodes").select("id,season_id,episode_number,title,description,runtime_seconds,release_date").in("season_id",seasonRows.map(x=>x.id)): {data:[],error:null};
 if(episodeResult.error){$("episodeList").textContent="Could not load episodes: "+episodeResult.error.message;return}
 const allEpisodes=episodeResult.data||[],episodes=allEpisodes.filter(x=>x.season_id===seasonId),episodeIds=episodes.map(x=>x.id);
 let assets=[];
 if(episodeIds.length){
  const assetResult=await db.from("video_assets").select("id,episode_id,asset_kind,processing_status,is_primary").in("episode_id",episodeIds);
  if(assetResult.error){$("episodeList").textContent="Could not load episode video status: "+assetResult.error.message;return}
  assets=assetResult.data||[];
 }
 const seasonTable="<div class='episode-section'><h4>Seasons</h4><table><thead><tr><th>SEASON</th><th>EPISODES</th><th>YEAR</th><th>ACTIONS</th></tr></thead><tbody>"+seasonRows.map(x=>{
  const count=allEpisodes.filter(ep=>ep.season_id===x.id).length;
  return "<tr><td><b>"+(x.season_number===0?"Specials (S00)":"Season "+x.season_number)+"</b><div class='muted'>"+esc(x.name||"")+"</div></td><td>"+count+"</td><td>"+esc(x.release_year||"—")+"</td><td><button class='outline season-edit' data-id='"+esc(x.id)+"' type='button'>Edit</button> <button class='outline danger season-delete' data-id='"+esc(x.id)+"' type='button'>Delete</button></td></tr>";
 }).join("")+"</tbody></table></div>";
 const episodeTable=episodes.length?"<div class='episode-section'><h4>"+(selectedSeason?.season_number===0?"Specials":"Season "+selectedSeason?.season_number)+" episodes</h4><table><thead><tr><th>EPISODE</th><th>TITLE</th><th>RUNTIME</th><th>MAIN VIDEO</th><th>ACTIONS</th></tr></thead><tbody>"+episodes.map(ep=>{
  const epAssets=assets.filter(a=>a.episode_id===ep.id),main=epAssets.filter(a=>a.asset_kind==="main"&&a.is_primary);
  const state=main.some(a=>a.processing_status==="ready")?"Ready":main.length?main.map(a=>a.processing_status).join(", "):"Not uploaded";
  return "<tr><td>E"+String(ep.episode_number).padStart(2,"0")+"</td><td><b>"+esc(ep.title)+"</b>"+(ep.release_date?"<div class='muted'>"+esc(ep.release_date)+"</div>":"")+"</td><td>"+(ep.runtime_seconds?Math.round(ep.runtime_seconds/60)+" min":"—")+"</td><td><span class='pill "+(state==="Ready"?"verified":"draft")+"'>"+esc(state)+"</span></td><td><button class='outline episode-edit' data-id='"+esc(ep.id)+"' type='button'>Edit</button> <button class='outline danger episode-delete' data-id='"+esc(ep.id)+"' type='button' "+(epAssets.length?"disabled title='Remove or archive linked video assets first'":"")+">Delete</button></td></tr>";
 }).join("")+"</tbody></table></div>":"<p class='muted'>No episodes in this season yet.</p>";
 $("episodeList").innerHTML=seasonTable+episodeTable;
 $("episodeList").querySelectorAll(".season-edit").forEach(button=>button.onclick=async()=>{
  const season=seasonRows.find(x=>x.id===button.dataset.id);if(!season)return;
  const numberText=prompt("Season number (0 is Specials):",String(season.season_number));if(numberText===null)return;
  const number=Number(numberText);if(!Number.isInteger(number)||number<0)return toast("Enter a whole season number of 0 or higher.");
  const name=prompt("Season name:",season.name||"");if(name===null)return;
  const yearText=prompt("Release year (leave blank if unknown):",season.release_year||"");if(yearText===null)return;
  const year=yearText.trim()?Number(yearText):null;if(year!==null&&(!Number.isInteger(year)||year<1888||year>2100))return toast("Enter a valid release year.");
  const result=await db.from("seasons").update({season_number:number,name:name.trim()||null,release_year:year}).eq("id",season.id);
  if(result.error)return toast("Season update failed: "+result.error.message);
  toast("Season updated.");await renderEpisodeManager();
 });
 $("episodeList").querySelectorAll(".season-delete").forEach(button=>button.onclick=async()=>{
  const season=seasonRows.find(x=>x.id===button.dataset.id);if(!season)return;
  const countResult=await db.from("episodes").select("id",{count:"exact",head:true}).eq("season_id",season.id);
  if(countResult.error)return toast("Could not check season episodes: "+countResult.error.message);
  if(countResult.count>0)return toast("This season still has "+countResult.count+" episode(s). Delete or move its episodes first.");
  if(!confirm("Delete this empty season?"))return;
  const result=await db.from("seasons").delete().eq("id",season.id);
  if(result.error)return toast("Season could not be deleted: "+result.error.message);
  toast("Season deleted.");await renderEpisodeManager();
 });
 $("episodeList").querySelectorAll(".episode-edit").forEach(button=>button.onclick=async()=>{
  const ep=episodes.find(x=>x.id===button.dataset.id);if(!ep)return;
  const title=prompt("Episode title:",ep.title);if(title===null)return;if(!title.trim())return toast("Episode title is required.");
  const numberText=prompt("Episode number:",String(ep.episode_number));if(numberText===null)return;
  const number=Number(numberText);if(!Number.isInteger(number)||number<1)return toast("Episode number must be a whole number greater than zero.");
  const runtimeText=prompt("Runtime in minutes (leave blank if unknown):",ep.runtime_seconds?String(Math.round(ep.runtime_seconds/60)):"");if(runtimeText===null)return;
  const runtime=runtimeText.trim()?Number(runtimeText):null;if(runtime!==null&&(!Number.isFinite(runtime)||runtime<=0||runtime>600))return toast("Enter a valid runtime in minutes.");
  const description=prompt("Episode description:",ep.description||"");if(description===null)return;
  const releaseDate=prompt("Release date (YYYY-MM-DD, optional):",ep.release_date||"");if(releaseDate===null)return;
  if(releaseDate.trim()&&!/^\d{4}-\d{2}-\d{2}$/.test(releaseDate.trim()))return toast("Use YYYY-MM-DD for the release date.");
  const result=await db.from("episodes").update({title:title.trim(),episode_number:number,runtime_seconds:runtime===null?null:Math.round(runtime*60),description:description.trim()||null,release_date:releaseDate.trim()||null}).eq("id",ep.id);
  if(result.error)return toast("Episode update failed: "+result.error.message);
  toast("Episode updated.");await renderEpisodeManager();
 });
 $("episodeList").querySelectorAll(".episode-delete:not(:disabled)").forEach(button=>button.onclick=async()=>{
  const ep=episodes.find(x=>x.id===button.dataset.id);if(!ep)return;
  const linked=assets.filter(a=>a.episode_id===ep.id);
  if(linked.length)return toast("This episode has linked video assets. Archive/remove those assets first to avoid orphaning Stream videos.");
  if(!confirm("Delete episode "+ep.episode_number+" — "+ep.title+"?"))return;
  const result=await db.from("episodes").delete().eq("id",ep.id);
  if(result.error)return toast("Episode could not be deleted: "+result.error.message);
  toast("Episode deleted.");await renderEpisodeManager();
 });
 await populateUploadEpisodes();
}
async function importTMDBEpisodes(){
 const title=titles.find(t=>t.id===$("episodeTitle").value);
 if(!title?.tmdb_id||title.tmdb_media_type!=="tv")return toast("This title does not have a TMDB TV-series ID.");
 const button=$("importTMDBEpisodes"),status=$("episodeImportStatus");button.disabled=true;status.textContent="Fetching season and episode metadata from TMDB…";
 try{
  const detail=await tmdbRequest("tv/"+Number(title.tmdb_id),{language:"en-US"});
  const seasonList=(detail.seasons||[]).filter(x=>Number(x.season_number)>=0&&Number(x.episode_count)>0).slice(0,30);
  if(!seasonList.length){status.textContent="TMDB did not return any seasons for this title.";return}
  const existingSeasons=await db.from("seasons").select("id,season_number").eq("title_id",title.id);
  if(existingSeasons.error)throw existingSeasons.error;
  const existingNumbers=new Set((existingSeasons.data||[]).map(x=>x.season_number));
  const newSeasonRows=seasonList.filter(x=>!existingNumbers.has(Number(x.season_number))).map(x=>({title_id:title.id,season_number:Number(x.season_number),name:x.name||null,description:x.overview||null,release_year:x.air_date?Number(String(x.air_date).slice(0,4)):null}));
  if(newSeasonRows.length){const added=await db.from("seasons").insert(newSeasonRows);if(added.error)throw added.error}
  const allSeasons=await db.from("seasons").select("id,season_number").eq("title_id",title.id);
  if(allSeasons.error)throw allSeasons.error;
  const seasonMap=new Map((allSeasons.data||[]).map(x=>[x.season_number,x.id]));
  const seasonIds=[...seasonMap.values()];
  const existingEpisodes=seasonIds.length?await db.from("episodes").select("season_id,episode_number").in("season_id",seasonIds):{data:[],error:null};
  if(existingEpisodes.error)throw existingEpisodes.error;
  const existingKeys=new Set((existingEpisodes.data||[]).map(x=>x.season_id+":"+x.episode_number));
  const fallbackRuntime=(detail.episode_run_time||detail.average_episode_run_time||[])[0]||null;
  const details=await Promise.all(seasonList.map(async season=>{try{return {season_number:Number(season.season_number),data:await tmdbRequest("tv/"+Number(title.tmdb_id)+"/season/"+Number(season.season_number),{language:"en-US"})}}catch(error){return {season_number:Number(season.season_number),error}}}));
  let failed=0,episodeRows=[];
  for(const result of details){if(result.error){failed++;continue}const seasonId=seasonMap.get(result.season_number);if(!seasonId)continue;for(const ep of result.data.episodes||[]){const number=Number(ep.episode_number);if(!Number.isInteger(number)||number<1||existingKeys.has(seasonId+":"+number))continue;episodeRows.push({season_id:seasonId,episode_number:number,title:ep.name||("Episode "+number),description:ep.overview||null,runtime_seconds:Number(ep.runtime||fallbackRuntime||0)>0?Math.round(Number(ep.runtime||fallbackRuntime)*60):null,release_date:ep.air_date||null});}}
  const limited=episodeRows.slice(0,500);
  if(limited.length){const added=await db.from("episodes").insert(limited);if(added.error)throw added.error}
  status.textContent="Imported "+newSeasonRows.length+" new season(s) and "+limited.length+" new episode(s)."+(failed?" "+failed+" season(s) could not be fetched.":"")+(episodeRows.length>500?" Import limit reached; run again to add the rest.":"");
  toast("TMDB episode metadata imported.");await renderEpisodeManager();
 }catch(error){status.textContent="TMDB episode import failed: "+error.message;toast(error.message)}
 finally{button.disabled=false}
}
async function populateUploadEpisodes(){
 const wrap=$("uploadEpisodeWrap"),select=$("uploadEpisode"),title=titles.find(t=>t.id===$("uploadTitle").value);
 if(!wrap||!select)return;
 const episodic=["series","anime"].includes(title?.content_type),previous=select.value;wrap.hidden=!episodic;
 if(!episodic){select.innerHTML="<option value=''>Not applicable</option>";return}
 select.innerHTML="<option value=''>Loading episodes…</option>";
 const seasons=await db.from("seasons").select("id,season_number,name").eq("title_id",title.id).order("season_number");
 if(seasons.error){select.innerHTML="<option value=''>Could not load episodes</option>";return}
 const seasonRows=seasons.data||[],ids=seasonRows.map(x=>x.id);
 if(!ids.length){select.innerHTML="<option value=''>Add a season and episode first</option>";return}
 const episodes=await db.from("episodes").select("id,season_id,episode_number,title").in("season_id",ids);
 if(episodes.error){select.innerHTML="<option value=''>Could not load episodes</option>";return}
 const seasonMap=new Map(seasonRows.map(x=>[x.id,x])),sorted=(episodes.data||[]).sort((a,b)=>(seasonMap.get(a.season_id)?.season_number??0)-(seasonMap.get(b.season_id)?.season_number??0)||a.episode_number-b.episode_number);
 select.innerHTML="<option value=''>Choose episode…</option>"+sorted.map(ep=>{
  const season=seasonMap.get(ep.season_id),label=season?.season_number===0?"S00 Specials":"S"+String(season?.season_number??0).padStart(2,"0");
  return "<option value='"+esc(ep.id)+"'>"+label+" E"+String(ep.episode_number).padStart(2,"0")+" · "+esc(ep.title)+"</option>";
 }).join("");
 if(sorted.some(ep=>ep.id===previous))select.value=previous;
}
async function refreshUploadStatus(){if(!activeUploadJobId)return;const{data}=await db.auth.getSession();const token=data.session?.access_token;if(!token)return;const response=await fetch(MEDIA_API+"/v1/admin/uploads/"+activeUploadJobId,{headers:{Authorization:"Bearer "+token}});const result=await response.json().catch(()=>({}));if(!response.ok){$("mediaStatus").textContent=result.error||"Could not check processing status.";return;}const state=result.video?.processing_state||result.job?.status||"unknown";$("mediaStatus").textContent=result.video?.ready_to_stream?"Ready to stream — encoding complete.":(state==="error"||result.job?.status==="failed")?"Processing failed: "+(result.job?.error_message||"Check Stream dashboard."):"Upload saved. Stream processing state: "+state+". Check again shortly.";}
async function verify(id){
 const license=licenses.find(x=>x.id===id),title=titles.find(x=>x.id===license?.title_id);
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Lusaka"}).format(new Date());
 if(!license||!title||!license.streaming_allowed||(license.starts_at&&license.starts_at>today)||(license.ends_at&&license.ends_at<today))return toast("An active creator distribution declaration is required before publishing.");
 const result=await db.from("video_assets").select("id,episode_id,asset_kind,processing_status,is_primary").eq("title_id",title.id);
 if(result.error)return toast("Could not verify video readiness: "+result.error.message);
 const main=(result.data||[]).filter(x=>x.asset_kind==="main"&&x.processing_status==="ready"&&x.is_primary);
 if(["series","anime"].includes(title.content_type)){
  const seasons=await db.from("seasons").select("id").eq("title_id",title.id);
  if(seasons.error)return toast("Could not check seasons: "+seasons.error.message);
  const ids=(seasons.data||[]).map(x=>x.id);
  if(!ids.length)return toast("Add a season and episode, then upload its main video before publishing.");
  const episodes=await db.from("episodes").select("id").in("season_id",ids);
  if(episodes.error)return toast("Could not check episodes: "+episodes.error.message);
  if(!episodes.data?.length)return toast("Add at least one episode and upload its main video before publishing.");
  const missing=episodes.data.filter(ep=>!main.some(asset=>asset.episode_id===ep.id));
  if(missing.length)return toast("Cannot publish yet: "+missing.length+" episode(s) do not have a ready main video.");
 }else if(!main.some(asset=>!asset.episode_id))return toast("Cannot publish yet: upload and process a ready Main video first.");
 if(!confirm("Have you reviewed the creator’s ownership or permission declaration, territory/date limits and separate download permission? All required main videos are ready. Confirm to approve and publish."))return;
 const a=await db.from("content_licenses").update({status:"verified",verified_by:user.id}).eq("id",id);
 if(a.error)return toast(a.error.message);
 const b=await db.from("titles").update({status:"published",published_at:new Date().toISOString()}).eq("id",license.title_id);
 if(b.error){toast("Rights verified, but publish failed: "+b.error.message);await load();return}
 toast("Creator declaration approved and title published.");await load();
}async function tmdbRequest(endpoint,params={}){const url=new URL(TMDB_PROXY);url.searchParams.set("endpoint",endpoint);for(const[k,v]of Object.entries(params))if(v!==undefined&&v!==null&&v!=="")url.searchParams.set(k,String(v));const response=await fetch(url);const payload=await response.json().catch(()=>({}));if(!response.ok)throw Error(payload.error||"TMDB request failed ("+response.status+").");return payload}
async function searchTMDB(){const q=$("tmdbSearch").value.trim();if(!q)return toast("Enter a title to search.");const status=$("tmdbSearchStatus"),results=$("tmdbResults"),button=$("tmdbSearchButton");button.disabled=true;status.textContent="Searching TMDB…";results.replaceChildren();try{const payload=await tmdbRequest("search/multi",{query:q,include_adult:"false",language:"en-US",page:"1"});const items=(payload.results||[]).filter(x=>x.media_type==="movie"||x.media_type==="tv").slice(0,10);if(!items.length){status.textContent="No matching movies or series found.";return}status.textContent="Select the correct result. Novex will then fetch the full metadata and artwork.";for(const item of items){const b=document.createElement("button");b.type="button";b.className="outline tmdb-result";const img=document.createElement("img");img.alt="";img.loading="lazy";img.src=item.poster_path?"https://image.tmdb.org/t/p/w92"+item.poster_path:"";const wrap=document.createElement("span");const name=document.createElement("b");name.textContent=item.title||item.name||"Untitled";const meta=document.createElement("small");meta.textContent=(item.media_type==="movie"?"Movie":"TV series")+" · "+((item.release_date||item.first_air_date||"").slice(0,4)||"Year unknown")+" · TMDB "+Number(item.vote_average||0).toFixed(1);wrap.append(name,meta);b.append(img,wrap);b.addEventListener("click",()=>selectTMDB(item));results.append(b)}}catch(error){status.textContent=error.message;toast(error.message)}finally{button.disabled=false}}
async function selectTMDB(item){
 const media=item.media_type==="tv"?"tv":"movie",status=$("tmdbSearchStatus");
 pendingTMDBSeasons=[];status.textContent="Fetching full details and artwork from TMDB…";
 document.querySelectorAll(".tmdb-result").forEach(b=>b.disabled=true);
 try{
  const detail=await tmdbRequest(media+"/"+Number(item.id),{language:"en-US",append_to_response:media==="movie"?"images,release_dates":"images,content_ratings","include_image_language":"en,null"});
  pendingTMDBSeasons=[];
  if(media==="tv"){
   const seasonsToImport=(detail.seasons||[]).filter(x=>Number(x.season_number)>=0&&Number(x.episode_count)>0).slice(0,30);
   status.textContent="Fetching episode details from TMDB…";
   const imported=await Promise.all(seasonsToImport.map(async season=>{
    try{
     const seasonDetail=await tmdbRequest("tv/"+Number(detail.id||item.id)+"/season/"+Number(season.season_number),{language:"en-US"});
     const fallbackRuntime=(detail.episode_run_time||detail.average_episode_run_time||[])[0]||null;
     const episodes=(seasonDetail.episodes||[]).filter(ep=>Number.isInteger(Number(ep.episode_number))&&Number(ep.episode_number)>0).map(ep=>({episode_number:Number(ep.episode_number),title:ep.name||("Episode "+ep.episode_number),description:ep.overview||null,runtime_seconds:Number(ep.runtime||fallbackRuntime||0)>0?Math.round(Number(ep.runtime||fallbackRuntime)*60):null,release_date:ep.air_date||null}));
     return {season_number:Number(season.season_number),name:season.name||null,description:seasonDetail.overview||season.overview||null,release_year:season.air_date?Number(String(season.air_date).slice(0,4)):null,episodes};
    }catch(error){return {season_number:Number(season.season_number),name:season.name||null,description:season.overview||null,release_year:season.air_date?Number(String(season.air_date).slice(0,4)):null,episodes:[],fetch_failed:true}}
   }));
   pendingTMDBSeasons=imported;
  }
  const genres=(detail.genres||[]).map(g=>g.name).filter(Boolean);
  const isAnimation=genres.some(g=>g.toLowerCase()==="animation")||(item.genre_ids||[]).includes(16);
  const isAnime=media==="tv"&&isAnimation&&String(detail.original_language||item.original_language||"").toLowerCase()==="ja";
  const year=String(detail.release_date||detail.first_air_date||item.release_date||item.first_air_date||"").slice(0,4);
  let certification="";
  if(media==="movie"){const us=(detail.release_dates?.results||[]).find(x=>x.iso_3166_1==="US");certification=(us?.release_dates||[]).map(x=>x.certification).find(Boolean)||""}
  else{const us=(detail.content_ratings?.results||[]).find(x=>x.iso_3166_1==="US");certification=us?.rating||""}
  const poster=detail.poster_path||item.poster_path||"",backdrop=detail.backdrop_path||item.backdrop_path||"",form=$("form").elements;
  form.title.value=detail.title||detail.name||item.title||item.name||"";
  form.type.value=isAnime?"anime":media==="movie"?"movie":"series";
  form.year.value=year;form.genre.value=genres.join(", ");form.language.value=detail.original_language||item.original_language||"";
  form.rating.value=certification;
  const runtime=media==="movie"?detail.runtime:(detail.episode_run_time||detail.average_episode_run_time||[])[0];
  form.runtime.value=runtime||"";form.description.value=detail.overview||item.overview||"";
  form.tmdb_id.value=String(detail.id||item.id||"");form.tmdb_media_type.value=media;
  form.tmdb_poster_path.value=poster;form.tmdb_backdrop_path.value=backdrop;
  form.tmdb_vote_average.value=String(detail.vote_average??item.vote_average??"");
  const preview=$("tmdbArtworkPreview");preview.replaceChildren();
  if(poster){const figure=document.createElement("figure"),img=document.createElement("img"),caption=document.createElement("figcaption");img.src="https://image.tmdb.org/t/p/w500"+poster;img.alt="TMDB poster for "+form.title.value;caption.textContent="Poster";figure.append(img,caption);preview.append(figure)}
  if(backdrop){const figure=document.createElement("figure"),img=document.createElement("img"),caption=document.createElement("figcaption");img.src="https://image.tmdb.org/t/p/w780"+backdrop;img.alt="TMDB backdrop for "+form.title.value;caption.textContent="Backdrop";figure.append(img,caption);preview.append(figure)}
  const episodeCount=pendingTMDBSeasons.reduce((n,x)=>n+x.episodes.length,0);
  const failedSeasons=pendingTMDBSeasons.filter(x=>x.fetch_failed).length;
  status.textContent="Imported full TMDB details for "+form.title.value+"."+(media==="tv"?" Imported "+pendingTMDBSeasons.length+" season(s) and "+episodeCount+" episode(s)."+(failedSeasons?" Some season details could not be fetched; you can add those episodes manually.":""):"")+" Check the details and rights declaration, then save the draft. Video files are uploaded separately.";
  toast("TMDB details and artwork loaded.");
 }catch(error){status.textContent="Could not load full TMDB details: "+error.message;toast(error.message)}
 finally{document.querySelectorAll(".tmdb-result").forEach(b=>b.disabled=false)}
}
$("tmdbSearchButton").onclick=searchTMDB;$("tmdbSearch").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();searchTMDB()}});$("add").onclick=()=>$("formPanel").hidden=false;$("close").onclick=()=>$("formPanel").hidden=true;$("search").oninput=renderTitles;if($("minimumRatings"))$("minimumRatings").oninput=renderRatingQueues;if($("refreshOffers"))$("refreshOffers").onclick=load;if($("offerForm"))$("offerForm").onsubmit=async e=>{e.preventDefault();const titleId=$("offerTitle").value,start=$("offerStarts").value,end=$("offerEnds").value,label=$("offerLabel").value.trim();if(!titleId||!start||!end)return toast("Choose a title and both offer dates.");const startsAt=new Date(start+"+02:00"),endsAt=new Date(end+"+02:00");if(!Number.isFinite(startsAt.getTime())||!Number.isFinite(endsAt.getTime())||endsAt<=startsAt)return toast("The end time must be later than the start time.");const title=titles.find(t=>t.id===titleId);if(!title||title.status!=="published")return toast("Only published titles can have a free offer.");$("offerSave").disabled=true;const row={title_id:titleId,label,starts_at:startsAt.toISOString(),ends_at:endsAt.toISOString(),enabled:true,created_by:user.id};const result=await db.from("limited_time_free_offers").upsert(row,{onConflict:"title_id"});$("offerSave").disabled=false;if(result.error)return toast("Offer could not be saved: "+result.error.message);toast("Limited-time free offer saved.");e.currentTarget.reset();$("offerLabel").value="Limited-Time Free";await load()};$("checkUploadStatus").onclick=refreshUploadStatus;if($("analyticsWindow"))$("analyticsWindow").onchange=loadAnalytics;if($("refreshAnalytics"))$("refreshAnalytics").onclick=loadAnalytics;$("uploadTitle").addEventListener("change",populateUploadEpisodes);
$("importTMDBEpisodes").addEventListener("click",importTMDBEpisodes);
$("episodeTitle").addEventListener("change",renderEpisodeManager);
$("seasonSelect").addEventListener("change",renderEpisodeManager);
$("addSeason").addEventListener("click",async()=>{
 const titleId=$("episodeTitle").value,rawNumber=$("seasonNumber").value.trim(),number=Number(rawNumber),name=$("seasonName").value.trim();
 if(!titleId||!rawNumber||!Number.isInteger(number)||number<0)return toast("Choose a series and enter a whole season number of 0 or higher.");
 const button=$("addSeason");button.disabled=true;
 try{
  const result=await db.from("seasons").insert({title_id:titleId,season_number:number,name:name||null});
  if(result.error)throw result.error;
  $("seasonNumber").value="";$("seasonName").value="";toast("Season added.");await renderEpisodeManager();
 }catch(error){toast(error.message?.includes("seasons_title_id_season_number_key")?"That season number already exists for this title.": "Season could not be added: "+error.message)}
 finally{button.disabled=false}
});
$("addEpisode").addEventListener("click",async()=>{
 const seasonId=$("seasonSelect").value,number=Number($("episodeNumber").value),name=$("episodeName").value.trim(),description=$("episodeDescription").value.trim(),runtimeText=$("episodeRuntime").value.trim(),runtime=runtimeText?Number(runtimeText):null;
 if(!seasonId||!Number.isInteger(number)||number<1||!name)return toast("Choose a season and enter an episode number and title.");
 if(runtime!==null&&(!Number.isFinite(runtime)||runtime<=0||runtime>600))return toast("Runtime must be between 1 and 600 minutes.");
 const button=$("addEpisode");button.disabled=true;
 try{
  const row={season_id:seasonId,episode_number:number,title:name,description:description||null,runtime_seconds:runtime===null?null:Math.round(runtime*60)};
  const result=await db.from("episodes").insert(row);if(result.error)throw result.error;
  $("episodeNumber").value="";$("episodeName").value="";$("episodeDescription").value="";$("episodeRuntime").value="";
  toast("Episode added. You can now upload its main video.");await renderEpisodeManager();
 }catch(error){toast(error.message?.includes("episodes_season_id_episode_number_key")?"That episode number already exists in this season.":"Episode could not be added: "+error.message)}
 finally{button.disabled=false}
});
$("mediaUploadForm").onsubmit=async e=>{e.preventDefault();const file=$("videoFile").files?.[0];const titleId=$("uploadTitle").value;const assetKind=$("assetKind").value;const selectedTitle=titles.find(t=>t.id===titleId);const episodeId=$("uploadEpisode")?.value||"";if(!file||!titleId)return toast("Choose a title and video file first.");if(["series","anime"].includes(selectedTitle?.content_type)&&assetKind==="main"&&!episodeId)return toast("Choose the episode this main video belongs to.");if(file.size>MAX_UPLOAD_BYTES)return toast("The video must be 1 GB or smaller.");if(file.size<1)return toast("The selected file is empty.");if(!/\.(mp4|mkv|mov|avi|flv|ts|ps|mxf|lxf|gxf|3gp|webm|mpg|mpeg|qt)$/i.test(file.name))return toast("Unsupported video container. Use MP4, MKV, MOV, AVI, FLV, MPEG-2 TS/PS, MXF, LXF, GXF, 3GP, WebM, MPG or QuickTime.");const{data,error}=await db.auth.getSession();if(error||!data.session)return toast("Your session expired. Sign in again.");const token=data.session.access_token;$("uploadSubmit").disabled=true;$("mediaProgress").hidden=false;$("mediaProgress").value=0;$("mediaStatus").textContent="Preparing secure upload…";try{const started=await fetch(MEDIA_API+"/v1/admin/uploads",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({title_id:titleId,asset_kind:assetKind,...(episodeId?{episode_id:episodeId}:{})})});const startData=await started.json();if(!started.ok)throw new Error(startData.error||"Could not prepare upload.");activeUploadJobId=startData.job_id;const uploadUrlResponse=await fetch(startData.upload_endpoint,{method:"POST",headers:{Authorization:"Bearer "+token,"Tus-Resumable":"1.0.0","Upload-Length":String(file.size)}});if(!uploadUrlResponse.ok){let detail="";try{detail=(await uploadUrlResponse.json()).error||""}catch{}throw new Error(detail||"Cloudflare Stream could not prepare the upload.");}const uploadUrl=uploadUrlResponse.headers.get("Location");if(!uploadUrl)throw new Error("Cloudflare Stream did not return a resumable upload URL.");const chunkSize=50*1024*1024;let offset=0;const reportProgress=()=>{const pct=Math.min(100,Math.round(offset/file.size*100));$("mediaProgress").value=pct;$("mediaStatus").textContent="Uploading to Cloudflare Stream… "+pct+"%";};while(offset<file.size){const chunkStartOffset=offset;const chunk=file.slice(chunkStartOffset,Math.min(chunkStartOffset+chunkSize,file.size));let transferred=false,lastError=null;for(let attempt=0;attempt<4&&!transferred;attempt++){try{const patch=await fetch(uploadUrl,{method:"PATCH",headers:{"Tus-Resumable":"1.0.0","Upload-Offset":String(offset),"Content-Type":"application/offset+octet-stream"},body:chunk});if(!patch.ok)throw new Error("Stream rejected an upload chunk ("+patch.status+").");const nextOffset=Number(patch.headers.get("Upload-Offset"));if(!Number.isSafeInteger(nextOffset)||nextOffset<=offset||nextOffset>file.size)throw new Error("Cloudflare Stream returned an invalid upload offset.");offset=nextOffset;transferred=true;reportProgress();}catch(error){lastError=error;if(attempt<3){await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)));try{const head=await fetch(uploadUrl,{method:"HEAD",headers:{"Tus-Resumable":"1.0.0"}});if(head.ok){const serverOffset=Number(head.headers.get("Upload-Offset"));if(Number.isSafeInteger(serverOffset)&&serverOffset>=0&&serverOffset<=file.size){offset=serverOffset;reportProgress();if(offset>chunkStartOffset)transferred=true;if(offset>=file.size){transferred=true;break;}}}}catch{}}}}if(!transferred)throw lastError||new Error("Upload could not continue.");}if(offset!==file.size)throw new Error("Upload ended before the full video was transferred.");$("mediaStatus").textContent="Upload received by Stream. Video encoding is now pending.";$("mediaProgress").value=100;toast("Video uploaded. Processing has started.");$("checkUploadStatus").hidden=false;$("uploadSubmit").disabled=false;refreshUploadStatus();}catch(error){$("mediaStatus").textContent=error.message;toast(error.message);$("uploadSubmit").disabled=false;}};$("form").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget),title={title:f.get("title").trim(),content_type:f.get("type"),release_year:f.get("year")?Number(f.get("year")):null,genre:f.get("genre").trim()||null,original_language:f.get("language").trim()||null,maturity_rating:f.get("rating").trim()||null,runtime_seconds:f.get("runtime")?Number(f.get("runtime"))*60:null,is_premium:f.get("premium")==="true",description:f.get("description").trim()||null,status:"draft",tmdb_id:f.get("tmdb_id")?Number(f.get("tmdb_id")):null,tmdb_media_type:f.get("tmdb_media_type")||null,tmdb_poster_path:f.get("tmdb_poster_path")||null,tmdb_backdrop_path:f.get("tmdb_backdrop_path")||null,tmdb_vote_average:f.get("tmdb_vote_average")?Number(f.get("tmdb_vote_average")):null,creator_id:user.id};const a=await db.from("titles").insert(title).select("id").single();if(a.error)return toast("Title could not be saved: "+a.error.message);const l={title_id:a.data.id,rights_holder:f.get("holder").trim(),license_type:f.get("license"),territory_codes:f.get("territories").split(",").map(x=>x.trim().toUpperCase()).filter(Boolean),evidence_reference:f.get("evidence").trim(),starts_at:f.get("starts")||null,ends_at:f.get("ends")||null,streaming_allowed:true,download_allowed:f.get("download_allowed")==="on",status:"pending"};const b=await db.from("content_licenses").insert(l);if(b.error){toast("Draft saved, rights record failed: "+b.error.message);await load();return}if(["series","anime"].includes(title.content_type)&&pendingTMDBSeasons.length){const seasonRows=pendingTMDBSeasons.map(x=>({title_id:a.data.id,season_number:x.season_number,name:x.name,description:x.description,release_year:x.release_year}));const seasonInsert=await db.from("seasons").insert(seasonRows).select("id,season_number");if(seasonInsert.error){toast("Draft and rights saved, but TMDB seasons could not be saved: "+seasonInsert.error.message);await load();return}const seasonIds=new Map((seasonInsert.data||[]).map(x=>[x.season_number,x.id]));const episodeRows=pendingTMDBSeasons.flatMap(x=>(x.episodes||[]).map(ep=>({season_id:seasonIds.get(x.season_number),episode_number:ep.episode_number,title:ep.title,description:ep.description,runtime_seconds:ep.runtime_seconds,release_date:ep.release_date}))).filter(x=>x.season_id);if(episodeRows.length){const episodeInsert=await db.from("episodes").insert(episodeRows);if(episodeInsert.error){toast("Draft and seasons saved, but some TMDB episodes could not be saved: "+episodeInsert.error.message);await load();return}}}pendingTMDBSeasons=[];e.currentTarget.reset();$("formPanel").hidden=true;toast("Draft, rights and TMDB episode metadata saved.");await load()};document.querySelectorAll("[data-page]").forEach(b=>b.onclick=()=>page(b.dataset.page));$("menu").onclick=()=>$("sidebar").classList.toggle("open");$("viewer").onclick=()=>location.href="../index.html";$("signout").onclick=async()=>{await db.auth.signOut();location.href="../auth/"};async function start(){const{data,error}=await db.auth.getSession();if(error||!data.session){location.replace("../auth/?next=admin");return}user=data.session.user;$("userEmail").textContent=user.email||"Novex admin";const p=await db.from("profiles").select("role").eq("id",user.id).single();if(p.error||!p.data){$("error").hidden=false;$("error").textContent="Unable to verify your account permissions.";document.querySelectorAll(".page").forEach(x=>x.hidden=true);return}if(p.data.role==="admin")canDeleteMovies=true;else{const m=await db.from("novex_team_members").select("role").eq("user_id",user.id).eq("is_active",true).maybeSingle();if(!m.data||!["content_manager","admin","super_admin"].includes(m.data.role)){$("error").hidden=false;$("error").textContent="Access denied. This account is not an administrator or active Novex team member.";document.querySelectorAll(".page").forEach(x=>x.hidden=true);await db.auth.signOut();return}canDeleteMovies=["admin","super_admin"].includes(m.data.role)}try{await load()}catch(e){$("error").hidden=false;$("error").textContent="Could not load admin data: "+e.message;document.querySelectorAll(".page").forEach(x=>x.hidden=true)}db.auth.onAuthStateChange((_e,s)=>{if(!s)location.replace("../auth/?next=admin")})}start();