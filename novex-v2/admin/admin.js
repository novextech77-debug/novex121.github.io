import{createClient}from"https://esm.sh/@supabase/supabase-js@2.89.0";import{SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY}from"../auth/config.js";const db=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});const MEDIA_API="https://novex-stream-media-api.novextech77.workers.dev";const TMDB_PROXY="https://novex-tmdb-proxy.novextech77.workers.dev/";const MAX_UPLOAD_BYTES=1*1024*1024*1024;const $=x=>document.getElementById(x);let titleCreateBusy=false,user,titles=[],licenses=[],offers=[],genres=[],genreAssignments=[],activeUploadJobId=null,ratingRows=[],minimumRatings=5,canDeleteMovies=false,accountRole="unknown",audienceRefreshTimer=null;function toast(s){$("toast").textContent=s;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2600)}function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}function page(n){document.querySelectorAll(".page").forEach(x=>x.hidden=x.id!==n+"Page");document.querySelectorAll("[data-page]").forEach(x=>x.classList.toggle("active",x.dataset.page===n));$("crumb").textContent=n.toUpperCase();$("pageTitle").textContent=n==="titles"?"Content library":n==="genres"?"Categories & genres":n==="licensing"?"Rights & licensing":n==="offers"?"Limited-Time Free":n==="ratings"?"Ratings & performance":n==="analytics"?"Viewer analytics":n==="downloads"?"Download analytics":n==="team"?"Team access":"Overview";$("sidebar").classList.remove("open");if(n==="analytics")loadAnalytics();if(n==="downloads")loadDownloads();if(n==="offers")renderOffers();if(n==="team")loadTeamMembers();if(n==="genres")loadGenres()}async function withTimeout(promise,label,ms=15000){let timer;try{return await Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+" timed out after "+Math.round(ms/1000)+" seconds. Check your connection and try again.")),ms)})])}finally{clearTimeout(timer)}}

async function loadGenres(){
 const target=$("genresTable");if(!target)return;target.textContent="Loading categories…";
 try{
  const [g,a]=await Promise.all([
   withTimeout(db.from("genres").select("id,name,slug,created_at").order("name"),"Categories"),
   withTimeout(db.from("title_genres").select("genre_id,title_id"),"Category assignments")
  ]);
  if(g.error)throw g.error;if(a.error)throw a.error;
  genres=g.data||[];genreAssignments=a.data||[];renderGenres();
 }catch(error){target.textContent="Categories could not be loaded: "+error.message}
}
function renderGenres(){
 const target=$("genresTable");if(!target)return;
 if(!genres.length){target.innerHTML="<p class='muted'>No categories have been created yet. Add the first category above.</p>";return}
 target.innerHTML="<table><thead><tr><th>CATEGORY</th><th>ASSIGNED TITLES</th><th>ASSIGN / REMOVE</th><th>ACTIONS</th></tr></thead><tbody>"+genres.map(g=>{
  const assigned=genreAssignments.filter(x=>x.genre_id===g.id),assignedIds=new Set(assigned.map(x=>x.title_id));
  const available=titles.filter(t=>!assignedIds.has(t.id)),linked=titles.filter(t=>assignedIds.has(t.id));
  const addOptions=available.map(t=>"<option value='"+esc(t.id)+"'>"+esc(t.title)+" · "+esc(t.content_type)+"</option>").join("");
  const removeOptions=linked.map(t=>"<option value='"+esc(t.id)+"'>"+esc(t.title)+"</option>").join("");
  return "<tr><td><b>"+esc(g.name)+"</b><div class='muted'>"+esc(g.slug)+"</div></td><td>"+assigned.length+"</td><td><div class='genre-assignment'><select aria-label='Assign title to "+esc(g.name)+"' data-genre-add='"+esc(g.id)+"'><option value=''>Assign a title…</option>"+addOptions+"</select><button class='outline genre-assign' data-id='"+esc(g.id)+"' type='button'>Assign</button><select aria-label='Remove title from "+esc(g.name)+"' data-genre-remove='"+esc(g.id)+"'><option value=''>Remove assignment…</option>"+removeOptions+"</select><button class='outline danger genre-unassign' data-id='"+esc(g.id)+"' type='button'>Remove</button></div></td><td><button class='outline genre-edit' data-id='"+esc(g.id)+"' type='button'>Edit</button> <button class='outline danger genre-delete' data-id='"+esc(g.id)+"' type='button'>Delete</button></td></tr>";
 }).join("")+"</tbody></table>";
 target.querySelectorAll(".genre-edit").forEach(button=>button.addEventListener("click",async()=>{
  const item=genres.find(x=>x.id===button.dataset.id);if(!item)return;
  const name=prompt("Edit category name:",item.name);if(name===null)return;
  const clean=name.trim();if(!clean)return toast("Enter a category name.");
  const slug=clean.toLowerCase().normalize("NFKD").replace(/[\\u0300-\\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
  try{
   const result=await db.from("genres").update({name:clean,slug}).eq("id",item.id);if(result.error)throw result.error;
   const linked=genreAssignments.filter(x=>x.genre_id===item.id);
   for(const link of linked){
    const titleRow=await db.from("titles").select("genre").eq("id",link.title_id).maybeSingle();if(titleRow.error)throw titleRow.error;
    const parts=String(titleRow.data?.genre||"").split(",").map(x=>x.trim()).filter(Boolean).map(x=>x.toLowerCase()===item.name.toLowerCase()?clean:x);
    const update=await db.from("titles").update({genre:parts.join(", ")||null}).eq("id",link.title_id);if(update.error)throw update.error;
   }
   toast("Category updated.");await loadGenres();
  }catch(error){toast("Category update failed: "+error.message)}
 }));
 target.querySelectorAll(".genre-delete").forEach(button=>button.addEventListener("click",async()=>{
  const item=genres.find(x=>x.id===button.dataset.id);if(!item)return;
  if(!confirm("Delete category '"+item.name+"'? Categories currently assigned to titles must be unassigned first."))return;
  try{const result=await db.from("genres").delete().eq("id",item.id);if(result.error)throw result.error;toast("Category deleted.");await loadGenres()}
  catch(error){toast("Category was not deleted. Remove its title assignments first. "+error.message)}
 }));
 target.querySelectorAll(".genre-assign").forEach(button=>button.addEventListener("click",async()=>{
  const select=target.querySelector("[data-genre-add='"+button.dataset.id+"']"),titleId=select?.value;if(!titleId)return toast("Choose a title to assign.");
  button.disabled=true;
  try{
   const result=await db.from("title_genres").upsert({title_id:titleId,genre_id:button.dataset.id},{onConflict:"title_id,genre_id"});if(result.error)throw result.error;
   const category=genres.find(x=>x.id===button.dataset.id);
   if(category){const titleRow=await db.from("titles").select("genre").eq("id",titleId).maybeSingle();if(titleRow.error)throw titleRow.error;const parts=String(titleRow.data?.genre||"").split(",").map(x=>x.trim()).filter(Boolean);if(!parts.some(x=>x.toLowerCase()===category.name.toLowerCase())){const update=await db.from("titles").update({genre:[...parts,category.name].join(", ")}).eq("id",titleId);if(update.error)throw update.error}}
   toast("Category assigned.");await loadGenres();
  }catch(error){toast("Assignment failed: "+error.message)}finally{button.disabled=false}
 }));
 target.querySelectorAll(".genre-unassign").forEach(button=>button.addEventListener("click",async()=>{
  const select=target.querySelector("[data-genre-remove='"+button.dataset.id+"']"),titleId=select?.value;if(!titleId)return toast("Choose a title assignment to remove.");
  button.disabled=true;
  try{
   const category=genres.find(x=>x.id===button.dataset.id);
   const result=await db.from("title_genres").delete().eq("genre_id",button.dataset.id).eq("title_id",titleId);if(result.error)throw result.error;
   if(category){const titleRow=await db.from("titles").select("genre").eq("id",titleId).maybeSingle();if(titleRow.error)throw titleRow.error;const parts=String(titleRow.data?.genre||"").split(",").map(x=>x.trim()).filter(x=>x&&x.toLowerCase()!==category.name.toLowerCase());const update=await db.from("titles").update({genre:parts.join(", ")||null}).eq("id",titleId);if(update.error)throw update.error}
   toast("Category removed from title.");await loadGenres();
  }catch(error){toast("Could not remove assignment: "+error.message)}finally{button.disabled=false}
 }));
}
$("genreForm")?.addEventListener("submit",async event=>{
 event.preventDefault();const input=$("genreName"),name=input.value.trim();if(!name)return;
 const slug=name.toLowerCase().normalize("NFKD").replace(/[\\u0300-\\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
 const button=$("genreCreate");button.disabled=true;$("genreStatus").textContent="Saving category…";
 try{const result=await db.from("genres").insert({name,slug});if(result.error)throw result.error;input.value="";$("genreStatus").textContent="Category saved.";toast("Category created.");await loadGenres()}
 catch(error){$("genreStatus").textContent="Category could not be saved: "+error.message;toast(error.message)}
 finally{button.disabled=false}
});
$("refreshGenres")?.addEventListener("click",loadGenres);

function setupAdminDropzones(){
 const configs=[["videoFile",1024*1024*1024],["artworkFile",8*1024*1024],["bulkVideoFiles",1024*1024*1024]];
 configs.forEach(([id,maxBytes])=>{
  const input=$(id),label=input?.closest("label");if(!input||!label||label.dataset.dropReady)return;
  label.dataset.dropReady="true";label.classList.add("novex-dropzone");
  const hint=document.createElement("span");hint.className="drop-hint";hint.textContent="Drag files here or tap to browse";label.append(hint);
  ["dragenter","dragover"].forEach(type=>label.addEventListener(type,event=>{event.preventDefault();label.classList.add("is-dragging")}));
  ["dragleave","dragend"].forEach(type=>label.addEventListener(type,event=>{event.preventDefault();if(!label.contains(event.relatedTarget))label.classList.remove("is-dragging")}));
  label.addEventListener("drop",event=>{
   event.preventDefault();label.classList.remove("is-dragging");
   const incoming=[...(event.dataTransfer?.files||[])];if(!incoming.length)return;
   const valid=(input.multiple?incoming:incoming.slice(0,1)).filter(file=>{const ok=id==="artworkFile"?file.type.startsWith("image/")&&["image/jpeg","image/png","image/webp","image/avif"].includes(file.type):file.type==="video/mp4"||file.name.toLowerCase().endsWith(".mp4");if(!ok){toast(file.name+": unsupported file type.");return false}if(file.size>maxBytes){toast(file.name+": file exceeds the "+(maxBytes/(1024*1024))+" MB limit.");return false}return true});
   if(!valid.length)return;
   const transfer=new DataTransfer();if(input.multiple&&input.files)Array.from(input.files).forEach(file=>transfer.items.add(file));valid.forEach(file=>transfer.items.add(file));
   input.files=transfer.files;input.dispatchEvent(new Event("change",{bubbles:true}));hint.textContent=valid.length+" file(s) selected";
  });
  input.addEventListener("change",()=>{hint.textContent=input.files?.length?input.files.length+" file(s) selected":"Drag files here or tap to browse"});
 });
}
setupAdminDropzones();
async function load(){
 const [a,b,o]=await Promise.all([
  withTimeout(db.from("titles").select("id,title,content_type,status,release_year,created_at,tmdb_id,tmdb_media_type,poster_object_key,backdrop_object_key").order("created_at",{ascending:false}),"Content library"),
  withTimeout(db.from("content_licenses").select("id,title_id,rights_holder,license_type,territory_codes,evidence_reference,status,streaming_allowed,download_allowed,starts_at,ends_at"),"Rights register"),
  withTimeout(db.from("limited_time_free_offers").select("*").order("starts_at",{ascending:false}),"Promotions")
 ]);
 if(a.error)throw new Error("Content library: "+a.error.message);
 if(b.error)throw new Error("Rights register: "+b.error.message);
 if(o.error)throw new Error("Promotions: "+o.error.message);
 titles=a.data||[];licenses=b.data||[];offers=o.data||[];
 const ids=titles.filter(t=>["movie","series","anime"].includes(t.content_type)).map(t=>t.id);
 if(ids.length){
  const r=await withTimeout(db.from("title_rating_summary").select("title_id,average_rating,rating_count").in("title_id",ids),"Content ratings");
  if(r.error)throw new Error("Content ratings: "+r.error.message);
  ratingRows=r.data||[];
 }else ratingRows=[];
 render();
 // Audience metrics are supplementary. Never hold the main dashboard refresh open for them.
 loadAudienceMetrics().catch(error=>console.warn("Audience metrics could not be refreshed:",error));
}function render(){const count=s=>titles.filter(x=>x.status===s).length;$("all").textContent=titles.length;$("published").textContent=count("published");$("drafts").textContent=count("draft");$("pending").textContent=licenses.filter(x=>x.status==="pending").length;const row=x=>"<tr><td><b>"+esc(x.title)+"</b></td><td>"+esc(x.content_type)+"</td><td><span class='pill "+esc(x.status)+"'>"+esc(x.status)+"</span></td><td>"+esc(x.release_year||"—")+"</td></tr>";$("recent").innerHTML=titles.length?"<table><thead><tr><th>TITLE</th><th>TYPE</th><th>STATUS</th><th>YEAR</th></tr></thead><tbody>"+titles.slice(0,6).map(row).join("")+"</tbody></table>":"<p class='muted'>No titles yet. Add your first content record.</p>";renderTitles();renderLicenses();renderArtworkUpload();renderMediaUpload();renderEpisodeManager();renderRatingQueues();renderOffers()}async function loadAudienceMetrics(){
 const active=$("activeViewers"),total=$("totalAccounts");
 if(!active||!total)return;
 const{data,error}=await db.rpc("get_admin_audience_metrics");
 if(error){active.textContent="—";total.textContent="—";active.title=error.message;return}
 const row=Array.isArray(data)?data[0]:data;
 active.textContent=Number(row?.active_viewers??0).toLocaleString("en-ZM");
 total.textContent=Number(row?.total_accounts??0).toLocaleString("en-ZM");
 active.title="Distinct accounts with a playback heartbeat in the last 45 seconds.";
}
function installAdminToolbar(role){
 const header=document.querySelector("main header");if(!header||$("adminTools"))return;
 const tools=document.createElement("div");tools.id="adminTools";tools.className="admin-tools";
 const roleTag=document.createElement("span");roleTag.className="role-tag";roleTag.textContent=role.replaceAll("_"," ").toUpperCase();roleTag.title="Permissions are enforced by your Novex account role.";
 const refreshed=document.createElement("span");refreshed.id="lastRefreshed";refreshed.className="refresh-time";refreshed.textContent="Data not refreshed";
 const refresh=document.createElement("button");refresh.type="button";refresh.id="refreshAdmin";refresh.className="outline";refresh.textContent="↻ Refresh";
 refresh.onclick=async()=>{refresh.disabled=true;refresh.textContent="Refreshing…";refreshed.textContent="Updating dashboard data…";try{await withTimeout(load(),"Dashboard refresh",35000);refreshed.textContent="Updated "+new Intl.DateTimeFormat("en-ZM",{timeZone:"Africa/Lusaka",hour:"2-digit",minute:"2-digit"}).format(new Date());toast("Admin dashboard refreshed.")}catch(error){refreshed.textContent="Refresh failed";toast("Refresh failed: "+error.message)}finally{refresh.disabled=false;refresh.textContent="↻ Refresh"}};
 tools.append(roleTag,refreshed,refresh);header.append(tools);
}
function lusakaDate(value){return new Intl.DateTimeFormat("en-ZM",{timeZone:"Africa/Lusaka",dateStyle:"medium",timeStyle:"short"}).format(new Date(value))}
function renderOffers(){const select=$("offerTitle");if(!select)return;const published=titles.filter(t=>t.status==="published");select.innerHTML=published.length?published.map(t=>"<option value='"+esc(t.id)+"'>"+esc(t.title)+" · "+esc(t.content_type)+"</option>").join(""):"<option value=''>No published titles available</option>";$("offerSave").disabled=!published.length;const now=Date.now();const table=offers.length?"<table><thead><tr><th>TITLE</th><th>OFFER WINDOW (LUSAKA)</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>"+offers.map(o=>{const t=titles.find(x=>x.id===o.title_id);const start=new Date(o.starts_at).getTime(),end=new Date(o.ends_at).getTime();const state=!o.enabled?"Paused":now<start?"Scheduled":now<end?"Live":"Expired";return "<tr><td><b>"+esc(t?.title||"Unknown title")+"</b><div class='muted'>"+esc(o.label)+"</div></td><td>"+esc(lusakaDate(o.starts_at))+"<br>to "+esc(lusakaDate(o.ends_at))+"</td><td><span class='pill "+(state==="Live"?"published":state==="Expired"?"unpublished":"draft")+"'>"+state+"</span></td><td><button class='outline offer-toggle' data-id='"+esc(o.id)+"' data-enabled='"+String(o.enabled)+"'>"+(o.enabled?"Pause":"Enable")+"</button></td></tr>"}).join("")+"</tbody></table>":"<p class='muted'>No limited-time offers have been scheduled yet.</p>";$("offersTable").innerHTML=table;document.querySelectorAll(".offer-toggle").forEach(b=>b.addEventListener("click",async()=>{b.disabled=true;const next=b.dataset.enabled!=="true";const result=await db.from("limited_time_free_offers").update({enabled:next}).eq("id",b.dataset.id);if(result.error){toast("Offer update failed: "+result.error.message);b.disabled=false;return}toast(next?"Offer enabled.":"Offer paused.");await load()}))}function renderRatingQueues(){const min=Math.max(1,Number($("minimumRatings")?.value||5));minimumRatings=min;const rows=ratingRows.map(r=>({...r,title:titles.find(t=>t.id===r.title_id)})).filter(r=>r.title&&["movie","series","anime"].includes(r.title.content_type)&&Number(r.rating_count)>=min);const sort=(a,b)=>Number(b.average_rating)-Number(a.average_rating);const high=[...rows].sort(sort).slice(0,10),low=[...rows].sort((a,b)=>Number(a.average_rating)-Number(b.average_rating)).slice(0,10);const table=list=>list.length?"<table><thead><tr><th>TITLE</th><th>AVERAGE</th><th>RATINGS</th><th>STATUS</th></tr></thead><tbody>"+list.map(r=>"<tr><td><b>"+esc(r.title.title)+"</b></td><td>★ "+Number(r.average_rating).toFixed(2)+"/5</td><td>"+Number(r.rating_count)+"</td><td>"+esc(r.title.status)+"</td></tr>").join("")+"</tbody></table>":"<p class='muted'>No titles meet the minimum rating count yet.</p>";$("highestRated").innerHTML=table(high);$("lowestRated").innerHTML=table(low);$("ratingThresholdLabel").textContent="Only movies, series and anime with at least "+min+" ratings are ranked."}async function loadDownloads(){
 const target=$("downloadsTable");if(!target)return;target.textContent="Loading private download activity…";
 const{data,error}=await db.auth.getSession();if(error||!data.session){target.textContent="Your session expired. Sign in again.";return}
 try{
  const response=await fetch(MEDIA_API+"/v1/admin/downloads",{headers:{Authorization:"Bearer "+data.session.access_token}});
  const payload=await response.json().catch(()=>({}));if(!response.ok)throw Error(payload.error||"Download analytics request failed.");
  $("downloadTotal").textContent=Number(payload.total_requests||0).toLocaleString();
  $("downloadUsers").textContent=Number(payload.unique_users||0).toLocaleString();
  const items=payload.items||[];
  target.innerHTML=items.length?"<table><thead><tr><th>CONTENT</th><th>LINKS ISSUED</th><th>UNIQUE ACCOUNTS</th><th>LATEST REQUEST</th></tr></thead><tbody>"+items.map(x=>"<tr><td><b>"+esc(x.title)+"</b><div class='muted'>"+esc(x.content_type)+"</div></td><td>"+Number(x.requests||0).toLocaleString()+"</td><td>"+Number(x.unique_users||0).toLocaleString()+"</td><td>"+(x.latest_request?esc(lusakaDate(x.latest_request)):"—")+"</td></tr>").join("")+"</tbody></table>":"<p class='muted'>No secure download links have been issued yet.</p>";
 }catch(error){target.textContent=error.message}
}
async function loadAnalytics(){const target=$("analyticsTable");if(!target)return;target.textContent="Loading private analytics…";const{data,error}=await db.auth.getSession();if(error||!data.session){target.textContent="Your session expired. Sign in again.";return}const window=$("analyticsWindow").value;try{const response=await fetch("https://novex-stream-analytics-api.novextech77.workers.dev/v1/admin/analytics?window="+encodeURIComponent(window),{headers:{Authorization:"Bearer "+data.session.access_token}});const payload=await response.json().catch(()=>({}));if(!response.ok)throw Error(payload.error||"Analytics request failed.");const items=payload.items||[];const titleMap=new Map(titles.map(t=>[t.id,t]));const episodeIds=items.map(x=>x.episode_id).filter(Boolean);let episodeMap=new Map();if(episodeIds.length){const e=await db.from("episodes").select("id,title,episode_number").in("id",[...new Set(episodeIds)]);if(!e.error)episodeMap=new Map((e.data||[]).map(x=>[x.id,x]))}const fmt=n=>Number(n||0).toLocaleString();const hours=n=>{const v=Number(n||0);return Math.floor(v/3600)+"h "+Math.floor(v%3600/60)+"m"};const total=items.reduce((a,x)=>({starts:a.starts+x.play_starts,completed:a.completed+x.completed_views,seconds:a.seconds+x.watch_seconds}),{starts:0,completed:0,seconds:0});const unique=new Set();/* unique viewers are intentionally scoped to each title/episode and are not summed across rows */$("analyticsStarts").textContent=fmt(total.starts);$("analyticsUnique").textContent=fmt(payload.unique_viewers_total);$("analyticsCompleted").textContent=fmt(total.completed);$("analyticsWatchTime").textContent=hours(total.seconds);$("analyticsTable").innerHTML=items.length?"<table><thead><tr><th>CONTENT</th><th>PLAY STARTS</th><th>UNIQUE VIEWERS</th><th>COMPLETED</th><th>WATCH TIME</th></tr></thead><tbody>"+items.map(x=>{const t=titleMap.get(x.title_id),ep=x.episode_id?episodeMap.get(x.episode_id):null;const label=(t?.title||"Unknown title")+(ep?" — E"+ep.episode_number+" "+(ep.title||""):"");return "<tr><td><b>"+esc(label)+"</b><div class='muted'>"+esc(t?.content_type||"")+"</div></td><td>"+fmt(x.play_starts)+"</td><td>"+fmt(x.unique_viewers)+"</td><td>"+fmt(x.completed_views)+"</td><td>"+hours(x.watch_seconds)+"</td></tr>"}).join("")+"</tbody></table>":"<p class='muted'>No validated playback sessions in this time window yet.</p>"}catch(e){target.textContent=e.message}}function renderTitles(){const q=$("search").value.toLowerCase(),list=titles.filter(x=>x.title.toLowerCase().includes(q)).sort((a,b)=>a.title.localeCompare(b.title,undefined,{sensitivity:"base",numeric:true})),draftCount=titles.filter(x=>x.status==="draft").length,bulkDelete=$("deleteAllDrafts");if(bulkDelete){bulkDelete.textContent=draftCount?"Delete all drafts ("+draftCount+")":"No drafts to delete";bulkDelete.disabled=draftCount===0} $("titlesTable").innerHTML=list.length?"<table><thead><tr><th>TITLE</th><th>TYPE</th><th>STATUS</th><th>YEAR</th><th>RIGHTS</th><th>ACTION</th></tr></thead><tbody>"+list.map(x=>{const l=licenses.find(y=>y.title_id===x.id);const action=canDeleteMovies&&x.status==="published"?"<button class='outline unpublish-content' data-id='"+esc(x.id)+"' data-title='"+esc(x.title)+"' type='button'>Unpublish</button> <button class='outline danger delete-content' data-id='"+esc(x.id)+"' data-title='"+esc(x.title)+"' data-type='"+esc(x.content_type)+"' type='button'>Delete content</button>":canDeleteMovies&&x.status==="draft"?"<button class='outline danger delete-content' data-id='"+esc(x.id)+"' data-title='"+esc(x.title)+"' data-type='"+esc(x.content_type)+"' type='button'>Delete draft</button>":"—";return "<tr><td><b>"+esc(x.title)+"</b></td><td>"+esc(x.content_type)+"</td><td><span class='pill "+esc(x.status)+"'>"+esc(x.status)+"</span></td><td>"+esc(x.release_year||"—")+"</td><td>"+esc(l?.status||"missing")+"</td><td>"+action+"</td></tr>"}).join("")+"</tbody></table>":"<p class='muted'>No titles found.</p>";document.querySelectorAll(".unpublish-content").forEach(b=>b.addEventListener("click",()=>unpublishContent(b.dataset.id,b.dataset.title)));document.querySelectorAll(".delete-content").forEach(b=>b.addEventListener("click",()=>deleteContentFromLibrary(b.dataset.id,b.dataset.title,b.dataset.type)));if(bulkDelete)bulkDelete.onclick=deleteAllDraftTitles}async function unpublishContent(id,title){if(!confirm("Unpublish '"+title+"'? It will disappear from the public catalogue and playback will be blocked. Its video files, rights records, ratings and viewer history will be kept. You can publish it again after reviewing rights and video readiness."))return;const result=await db.from("titles").update({status:"unpublished",published_at:null}).eq("id",id).eq("status","published").select("id").maybeSingle();if(result.error)return toast("Unpublish failed: "+result.error.message);if(!result.data)return toast("This title is no longer published. Refreshing the library.");toast("Title unpublished. Its records and media were preserved.");await load()}async function deleteAllDraftTitles(){
 const drafts=titles.filter(x=>x.status==="draft");
 if(!drafts.length)return toast("There are no drafts to delete.");
 const names=drafts.slice(0,5).map(x=>"• "+x.title).join("\n");
 const extra=drafts.length>5?"\n…and "+(drafts.length-5)+" more.":"";
 if(!confirm("Permanently delete all "+drafts.length+" draft title(s)?\n\n"+names+extra+"\n\nOnly titles currently marked draft will be deleted. Published and unpublished titles will be kept. Associated Stream/R2 video files, upload jobs and related catalogue records will also be removed. This cannot be undone."))return;
 const button=$("deleteAllDrafts");if(button){button.disabled=true;button.textContent="Deleting drafts…"}
 const{data,error}=await db.auth.getSession();
 if(error||!data.session){if(button){button.disabled=false}return toast("Your session expired. Sign in again.")}
 let deleted=0,failedTitle=null,failure=null;
 for(const draft of drafts){
  try{
   const response=await fetch(MEDIA_API+"/v1/admin/titles/"+encodeURIComponent(draft.id),{method:"DELETE",headers:{Authorization:"Bearer "+data.session.access_token}});
   const result=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(result.error||"Deletion failed.");
   deleted++;
  }catch(error){failedTitle=draft.title;failure=error.message;break}
 }
 if(deleted===drafts.length)toast("Successfully deleted all "+deleted+" drafts and their associated media.");
 else toast("Deleted "+deleted+" of "+drafts.length+" drafts. Stopped at "+(failedTitle||"the next draft")+": "+(failure||"Deletion failed."));
 await load();
}
async function deleteContentFromLibrary(id,title,type){if(!confirm("Permanently delete '"+title+"' ("+type+")? This removes the content from Novex, deletes associated Cloudflare Stream and R2 video files (including active multipart uploads), and removes related catalogue records such as seasons, episodes, rights, ratings, watchlists and playback history where database relationships cascade. This cannot be undone."))return;const{data,error}=await db.auth.getSession();if(error||!data.session)return toast("Your session expired. Sign in again.");const buttons=document.querySelectorAll(".delete-content");buttons.forEach(b=>b.disabled=true);try{const response=await fetch(MEDIA_API+"/v1/admin/titles/"+encodeURIComponent(id),{method:"DELETE",headers:{Authorization:"Bearer "+data.session.access_token}});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||"Content deletion failed.");toast("Deleted "+(result.title||title)+".");await load()}catch(error){toast(error.message);buttons.forEach(b=>b.disabled=false)}}function renderLicenses(){const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Lusaka"}).format(new Date());const expiring=licenses.filter(l=>l.status==="verified"&&l.ends_at&&l.ends_at>=today&&Math.round((Date.parse(l.ends_at+"T00:00:00Z")-Date.parse(today+"T00:00:00Z"))/86400000)<=7);const alert=$("rightsExpiryAlert");if(alert){alert.hidden=!expiring.length;alert.innerHTML=expiring.length?"<b>Rights expiring within 7 days</b><p>"+expiring.map(l=>{const t=titles.find(x=>x.id===l.title_id);const days=Math.round((Date.parse(l.ends_at+"T00:00:00Z")-Date.parse(today+"T00:00:00Z"))/86400000);return esc(t?.title||"Unknown title")+" — "+(days===0?"expires today":"expires in "+days+" day"+(days===1?"":"s"))+" ("+esc(l.ends_at)+")"}).join("<br>")+"</p><p>Review renewal or unpublish affected titles before their rights expire.</p>":""}const expiry=l=>{if(!l.ends_at)return"Not specified";const days=Math.round((Date.parse(l.ends_at+"T00:00:00Z")-Date.parse(today+"T00:00:00Z"))/86400000);return days<0?"Expired · "+l.ends_at:days===0?"Expires today · "+l.ends_at:days<=7?"Expires in "+days+"d · "+l.ends_at:l.ends_at};$("licenseTable").innerHTML=licenses.length?"<table><thead><tr><th>TITLE</th><th>RIGHTS HOLDER</th><th>TYPE</th><th>TERRITORIES</th><th>DOWNLOADS</th><th>EXPIRY</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>"+licenses.map(l=>{const t=titles.find(x=>x.id===l.title_id);return "<tr><td>"+esc(t?.title||"Unknown")+"</td><td>"+esc(l.rights_holder)+"</td><td>"+esc(l.license_type)+"</td><td>"+esc((l.territory_codes||[]).join(", "))+"</td><td>"+(l.download_allowed?"Allowed":"Not licensed")+"</td><td>"+esc(expiry(l))+"</td><td><span class='pill "+esc(l.status)+"'>"+esc(l.status)+"</span></td><td>"+(l.status==="pending"?"<button class='outline verify' data-id='"+l.id+"'>Review & verify</button> <button class='outline danger delete-rights' data-id='"+l.id+"'>Delete</button>":(l.status==="verified"&&t?.status!=="published"?"<button class='outline verify' data-id='"+l.id+"'>Retry publish</button>":"—"))+"</td></tr>"}).join("")+"</tbody></table>":"<p class='muted'>No rights records yet.</p>";document.querySelectorAll(".verify").forEach(b=>b.addEventListener("click",()=>verify(b.dataset.id)));document.querySelectorAll(".delete-rights").forEach(b=>b.addEventListener("click",()=>deletePendingRights(b.dataset.id)))}async function deletePendingRights(id){const license=licenses.find(x=>x.id===id);if(!license||license.status!=="pending")return toast("Only pending creator-rights declarations can be deleted.");const title=titles.find(x=>x.id===license.title_id);if(!confirm("Delete this pending rights declaration for “"+(title?.title||"this title")+"”? This removes the pending declaration only. The draft title and any media are kept. This cannot be undone."))return;const result=await db.from("content_licenses").delete().eq("id",id).eq("status","pending").select("id").maybeSingle();if(result.error)return toast("Rights declaration could not be deleted: "+result.error.message);if(!result.data)return toast("This declaration is no longer pending. Refreshing.");toast("Pending rights declaration deleted.");await load()}function renderArtworkUpload(){const select=$("artworkTitle");if(!select)return;const old=select.value;select.innerHTML=titles.length?titles.map(t=>"<option value='"+esc(t.id)+"'>"+esc(t.title)+" · "+esc(t.content_type)+"</option>").join(""):"<option value=''>No titles available</option>";if(titles.some(t=>t.id===old))select.value=old;$("artworkUploadButton").disabled=!titles.length;const file=$("artworkFile");if(file)file.accept="image/jpeg,image/png,image/webp,image/avif"}
function renderMediaUpload(){
 const select=$("uploadTitle");if(!select)return;
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Lusaka"}).format(new Date());
 const eligible=titles.filter(t=>licenses.some(l=>l.title_id===t.id&&l.status==="verified"&&l.streaming_allowed&&(!l.starts_at||l.starts_at<=today)&&(!l.ends_at||l.ends_at>=today)));
 const old=select.value;
 select.innerHTML=eligible.length?eligible.map(t=>"<option value='"+esc(t.id)+"'>"+esc(t.title)+" ("+esc(t.content_type)+")</option>").join(""):"<option value=''>No titles with an active creator rights declaration</option>";
 if(eligible.some(t=>t.id===old))select.value=old;
 $("uploadRightsHint").textContent=eligible.length?"Rights are verified. Series and anime use the bulk episode uploader; movies keep the standard single-video uploader.":"Verify the title’s rights declaration in Rights & licensing before uploading. Pending declarations cannot be uploaded.";
 refreshUploadMode();
 renderUploadedAssets();
}
async function refreshUploadMode(){
 const title=titles.find(t=>t.id===$("uploadTitle").value),episodic=["series","anime"].includes(title?.content_type);
 $("mediaUploadForm").classList.toggle("episodic-upload-mode",episodic);
 $("bulkEpisodePanel").hidden=!episodic;
 $("movieVideoField").hidden=episodic;
 $("assetKind").hidden=episodic;
 $("uploadSubmit").hidden=episodic;
 $("uploadSubmit").disabled=!title||episodic;
 if(episodic){$("assetKind").value="main";await loadBulkEpisodeOptions();await populateBulkSeasons();renderBulkQueue()}
}
async function populateBulkSeasons(){
 const select=$("bulkSeason"),tools=$("bulkSeasonTools"),titleId=$("uploadTitle").value;if(!select)return;
 const previous=select.value;const result=await db.from("seasons").select("id,season_number,name").eq("title_id",titleId).order("season_number");
 if(result.error)throw result.error;
 const rows=result.data||[];select.innerHTML=rows.length?rows.map(s=>"<option value='"+esc(s.id)+"'>"+(s.season_number===0?"Specials":"Season "+s.season_number)+(s.name?" · "+esc(s.name):"")+"</option>").join(""):"<option value=''>No seasons yet — add one below</option>";
 if(rows.some(s=>s.id===previous))select.value=previous;
 tools.hidden=false;
 $("startBulkUpload").disabled=!bulkFiles.length||!rows.length;
}

async function renderUploadedAssets(){
 const target=$("uploadedAssets");if(!target)return;target.textContent="Loading uploaded videos…";
 const result=await db.from("video_assets").select("id,title_id,episode_id,asset_kind,processing_status,is_primary,created_at").order("created_at",{ascending:false});if(result.error){target.textContent="Could not load uploads: "+result.error.message;return}
 const assets=result.data||[],episodeIds=[...new Set(assets.map(a=>a.episode_id).filter(Boolean))],titleMap=new Map(titles.map(t=>[t.id,t]));
 const episodes=episodeIds.length?await db.from("episodes").select("id,season_id,title,episode_number").in("id",episodeIds):{data:[],error:null};if(episodes.error){target.textContent="Could not load episode details: "+episodes.error.message;return}
 const seasonIds=[...new Set((episodes.data||[]).map(e=>e.season_id).filter(Boolean))],seasons=seasonIds.length?await db.from("seasons").select("id,season_number,name").in("id",seasonIds):{data:[],error:null};if(seasons.error){target.textContent="Could not load season details: "+seasons.error.message;return}
 const episodeMap=new Map((episodes.data||[]).map(e=>[e.id,e])),seasonMap=new Map((seasons.data||[]).map(s=>[s.id,s])),groups=new Map();
 for(const asset of assets){const title=titleMap.get(asset.title_id),ep=episodeMap.get(asset.episode_id),season=ep?seasonMap.get(ep.season_id):null,key=asset.title_id+"|"+(season?.id||"unassigned");if(!groups.has(key))groups.set(key,{title:title?.title||"Unknown title",season:season?(season.season_number===0?"Specials":"Season "+season.season_number)+(season.name?" · "+season.name:""):"Title-level media",items:[]});groups.get(key).items.push({asset,ep})}
 const ordered=[...groups.values()].sort((x,y)=>x.title.localeCompare(y.title,undefined,{sensitivity:"base",numeric:true})||x.season.localeCompare(y.season,undefined,{sensitivity:"base",numeric:true}));
 const rows=ordered.map(group=>"<tr><td colspan='5'><b>"+esc(group.title)+"</b><div class='muted'>"+esc(group.season)+"</div></td></tr>"+group.items.sort((x,y)=>(x.ep?.episode_number??0)-(y.ep?.episode_number??0)).map(({asset,ep})=>{const label=ep?"Episode "+ep.episode_number+" · "+ep.title:group.title;return "<tr><td>　"+esc(label)+"</td><td>"+esc(asset.asset_kind)+"</td><td><span class='pill "+(asset.processing_status==="ready"?"verified":"draft")+"'>"+esc(asset.processing_status)+"</span></td><td>"+(asset.is_primary?"Main":"—")+"</td><td>"+(canDeleteMovies?"<button class='outline danger asset-delete' data-id='"+esc(asset.id)+"' data-label='"+esc(group.title+" · "+group.season+" · "+label+" · "+asset.asset_kind)+"' type='button'>Delete upload</button>":"Admin only")+"</td></tr>"}).join("")).join("");
 target.innerHTML=assets.length?"<table><thead><tr><th>TITLE / SEASON / EPISODE</th><th>ASSET</th><th>STATUS</th><th>ROLE</th><th>ACTION</th></tr></thead><tbody>"+rows+"</tbody></table>":"<p class='muted'>No uploaded video assets. Your team can start fresh uploads above.</p>";
 target.querySelectorAll(".asset-delete").forEach(b=>b.onclick=()=>deleteUploadedAsset(b.dataset.id,b.dataset.label));const clear=$("clearAllUploads");if(clear){clear.hidden=!canDeleteMovies||assets.length===0;clear.onclick=deleteAllUploadedAssets}
}
async function deleteUploadedAsset(id,label){
 if(!confirm("Permanently delete this uploaded video and its upload record?\n\n"+label+"\n\nThis cannot be undone."))return;const{data,error}=await db.auth.getSession();if(error||!data.session)return toast("Your session expired. Sign in again.");
 const buttons=document.querySelectorAll(".asset-delete");buttons.forEach(b=>b.disabled=true);
 try{const response=await fetch(MEDIA_API+"/v1/admin/assets/"+encodeURIComponent(id),{method:"DELETE",headers:{Authorization:"Bearer "+data.session.access_token}});const payload=await response.json().catch(()=>({}));if(!response.ok)throw Error(payload.error||"Upload deletion failed.");toast("Uploaded video deleted.");await renderUploadedAssets();await renderEpisodeManager()}catch(error){toast(error.message);buttons.forEach(b=>b.disabled=false)}
}
async function deleteAllUploadedAssets(){
 const result=await db.from("video_assets").select("id");if(result.error)return toast("Could not count uploaded videos: "+result.error.message);const count=result.data?.length||0;if(!count)return toast("There are no uploads to delete.");
 if(!confirm("Permanently delete ALL "+count+" uploaded video assets, their Cloudflare Stream files and upload records? Titles, season/episode records and rights declarations will remain. This cannot be undone."))return;
 const{data,error}=await db.auth.getSession();if(error||!data.session)return toast("Your session expired. Sign in again.");const clear=$("clearAllUploads");if(clear)clear.disabled=true;
 try{const response=await fetch(MEDIA_API+"/v1/admin/assets",{method:"DELETE",headers:{Authorization:"Bearer "+data.session.access_token}});const payload=await response.json().catch(()=>({}));if(!response.ok)throw Error(payload.error||"Could not clear all uploads.");toast("Deleted "+Number(payload.deleted_assets||0)+" uploaded video asset(s).");await renderUploadedAssets();await renderEpisodeManager()}catch(error){toast(error.message)}finally{if(clear)clear.disabled=false}
}
async function renderEpisodeManager(){
 const titleSelect=$("episodeTitle"),seasonSelect=$("seasonSelect");if(!titleSelect||!seasonSelect)return;
 const options=titles.filter(t=>["series","anime"].includes(t.content_type)),previous=titleSelect.value;
 titleSelect.innerHTML=options.length?options.map(t=>"<option value='"+esc(t.id)+"'>"+esc(t.title)+"</option>").join(""):"<option value=''>No series or anime titles yet</option>";
 if(options.some(t=>t.id===previous))titleSelect.value=previous;
 const titleId=titleSelect.value;
if(!titleId){seasonSelect.innerHTML="<option value=''>Add a series first</option>";$("episodeList").textContent="Create a series or anime title to manage its episodes.";await populateUploadEpisodes();return}
 const seasons=await db.from("seasons").select("id,season_number,name,description,release_year").eq("title_id",titleId).order("season_number");
 if(seasons.error){$("episodeList").textContent="Could not load seasons: "+seasons.error.message;return}
 const seasonRows=seasons.data||[],oldSeason=seasonSelect.value;
 seasonSelect.innerHTML=seasonRows.length?"<option value=''>Choose a season…</option>"+seasonRows.map(x=>"<option value='"+esc(x.id)+"'>"+(x.season_number===0?"Specials":"Season "+x.season_number)+(x.name?" · "+esc(x.name):"")+"</option>").join(""):"<option value=''>No seasons yet</option>";
 seasonSelect.disabled=!seasonRows.length;
 const firstSeasonPrompt=$("firstSeasonPrompt");if(firstSeasonPrompt)firstSeasonPrompt.hidden=seasonRows.length>0;
 if(seasonRows.some(x=>x.id===oldSeason))seasonSelect.value=oldSeason;
 else if(seasonRows.length)seasonSelect.value=seasonRows[0].id;
 const seasonId=seasonSelect.value;
 $("addEpisode").disabled=!seasonId;
 if(!seasonId){
  $("episodeList").innerHTML=seasonRows.length?"<p class='muted'>Choose a season to view its episodes.</p>":"<p class='muted'>Add a season, then add episodes to it.</p>";
  await populateUploadEpisodes();return;
 }
 const selectedSeason=seasonRows.find(x=>x.id===seasonId);
 const episodeResult=seasonRows.length?await db.from("episodes").select("id,season_id,episode_number,title,description,runtime_seconds,release_date,is_published").in("season_id",seasonRows.map(x=>x.id)): {data:[],error:null};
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
  return "<tr><td>E"+String(ep.episode_number).padStart(2,"0")+"</td><td><b>"+esc(ep.title)+"</b>"+(ep.release_date?"<div class='muted'>"+esc(ep.release_date)+"</div>":"")+"</td><td>"+(ep.runtime_seconds?Math.round(ep.runtime_seconds/60)+" min":"—")+"</td><td><span class='pill "+(state==="Ready"?"verified":"draft")+"'>"+esc(state)+"</span></td><td>"+(state==="Ready"?(ep.is_published?"<span class='pill published'>Published</span> <button class='outline episode-unpublish' data-id='"+esc(ep.id)+"' type='button'>Unpublish</button>":"<button class='outline episode-publish' data-id='"+esc(ep.id)+"' type='button' "+(titles.find(t=>t.id===titleId)?.status!=="published"?"disabled title='Publish the series title first'":"")+">Publish episode</button>"):"<span class='muted'>Awaiting ready video</span>")+" <button class='outline episode-edit' data-id='"+esc(ep.id)+"' type='button'>Edit</button> <button class='outline danger episode-delete' data-id='"+esc(ep.id)+"' type='button' "+(epAssets.length?"disabled title='Remove or archive linked video assets first'":"")+">Delete</button></td></tr>";
 }).join("")+"</tbody></table></div>":"<p class='muted'>No episodes in this season yet.</p>";
 $("episodeList").innerHTML=seasonTable+episodeTable;
 $("episodeList").querySelectorAll(".season-edit").forEach(button=>button.onclick=async()=>{
  const season=seasonRows.find(x=>x.id===button.dataset.id);if(!season)return;
  const numberText=prompt("Season number (0 is Specials):",String(season.season_number));if(numberText===null)return;
  const number=Number(numberText);if(!Number.isInteger(number)||number<0)return toast("Enter a whole season number of 0 or higher.");
  const name=prompt("Season name:",season.name||"");if(name===null)return;
  const yearText=prompt("Release year (leave blank if unknown):",season.release_year||"");if(yearText===null)return;
  const year=yearText.trim()?Number(yearText):null;if(year!==null&&(!Number.isInteger(year)||year<1888||year>2100))return toast("Enter a valid release year.");
  const description=prompt("Season description:",season.description||"");if(description===null)return;
  const result=await db.from("seasons").update({season_number:number,name:name.trim()||null,release_year:year,description:description.trim()||null}).eq("id",season.id);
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
 $("episodeList").querySelectorAll(".episode-publish,.episode-unpublish").forEach(button=>button.onclick=async()=>{
  const ep=episodes.find(x=>x.id===button.dataset.id);if(!ep)return;
  const publish=button.classList.contains("episode-publish");
  if(publish&&titles.find(t=>t.id===titleId)?.status!=="published")return toast("Publish the series title first.");
  const ready=assets.some(a=>a.episode_id===ep.id&&a.asset_kind==="main"&&a.is_primary&&a.processing_status==="ready");
  if(publish&&!ready)return toast("This episode's main video is not ready yet.");
  button.disabled=true;
  const result=await db.from("episodes").update({is_published:publish}).eq("id",ep.id).select("id").maybeSingle();
  if(result.error){button.disabled=false;return toast("Episode publication failed: "+result.error.message)}
  toast(publish?"Episode published and available to viewers.":"Episode unpublished.");
  await renderEpisodeManager();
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
async function populateUploadEpisodes(){
 const wrap=$("uploadEpisodeWrap");if(wrap)wrap.hidden=true;
}

function restoreUploadRecovery(){let saved;try{saved=JSON.parse(localStorage.getItem("novex_upload_recovery_v1")||"null")}catch{}if(!saved)return;activeUploadJobId=saved.jobId;$("resumeUpload").hidden=false;$("checkUploadStatus").hidden=false;$("mediaStatus").textContent="Interrupted upload found: "+saved.fileName+" ("+(saved.fileSize/1024/1024).toFixed(1)+" MB). Select the same file and choose Resume interrupted upload.";startUploadStatusPolling();}
const uploadStatusPollTimers=new Map();
async function refreshUploadStatus(jobId=activeUploadJobId,updateUI=true){
 if(!jobId)return null;
 const{data}=await db.auth.getSession();const token=data.session?.access_token;if(!token)return null;
 const response=await fetch(MEDIA_API+"/v1/admin/uploads/"+encodeURIComponent(jobId),{headers:{Authorization:"Bearer "+token}});
 const result=await response.json().catch(()=>({}));
 if(!response.ok){if(updateUI)$("mediaStatus").textContent=result.error||"Could not check processing status.";return null;}
 const state=result.video?.processing_state||result.job?.status||"unknown";
 const captions=result.video?.captions;
 const captionLabel=captions?.label||captions?.language||"Source-language captions";
 const captionText=captions?.status==="ready"?captionLabel+" captions ready.":captions?.status==="inprogress"?captionLabel+" captions are being generated…":captions?.status==="unsupported"?"Cloudflare does not auto-generate captions for this source language; upload a WebVTT file.":captions?.status==="error"?"Video ready; caption generation needs attention.":"";
 if(updateUI)$("mediaStatus").textContent=result.video?.adaptive_streaming?"Adaptive HLS is ready. "+captionText:result.video?.original_fallback&&state==="error"?"Adaptive encoding failed; the original MP4 remains available. "+(result.job?.error_message||""):result.video?.original_fallback?"Original MP4 is ready; adaptive HLS encoding is processing ("+state+"). Playback remains available.":result.video?.quality==="original"?"Original MP4 is stored and ready to play.":result.video?.ready_to_stream?"Ready to stream. "+captionText:(state==="error"||result.job?.status==="failed")?"Processing failed: "+(result.job?.error_message||"Check Stream dashboard."):"Upload saved. Stream processing state: "+state+". Check again shortly.";
 return result;
}
function startUploadStatusPolling(jobId=activeUploadJobId){
 if(!jobId)return;
 const existing=uploadStatusPollTimers.get(jobId);if(existing)clearTimeout(existing);
 let attempts=0;
 const poll=async()=>{
  attempts++;
  const result=await refreshUploadStatus(jobId,jobId===activeUploadJobId);
  const ready=Boolean(result?.video?.ready_to_stream);
  const r2Ready=result?.video?.quality==="original";
  const captionState=result?.video?.captions?.status;
  const failed=result?.job?.status==="failed"||result?.video?.processing_state==="error";
  if(failed||(ready&&(r2Ready||captionState==="ready"||captionState==="error"||captionState==="unavailable"))||attempts>=100){uploadStatusPollTimers.delete(jobId);return;}
  uploadStatusPollTimers.set(jobId,setTimeout(poll,20000));
 };
 poll();
}async function verify(id){
 const license=licenses.find(x=>x.id===id),title=titles.find(x=>x.id===license?.title_id);
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Lusaka"}).format(new Date());
 if(!license||!title||!license.streaming_allowed||(license.starts_at&&license.starts_at>today)||(license.ends_at&&license.ends_at<today))return toast("An active creator distribution declaration is required.");
 if(license.status==="pending"){
  if(!confirm("Review the creator's ownership/permission declaration, evidence reference, territories and dates. Only approve if Novex has verified the distribution rights. Approve rights now so the team can upload the season and episode videos?"))return;
  const approved=await db.from("content_licenses").update({status:"verified",verified_by:user.id}).eq("id",id).eq("status","pending");
  if(approved.error)return toast("Rights verification failed: "+approved.error.message);
  toast("Rights verified. You can now upload the season and episode videos. Publishing remains locked until all required videos are ready.");
  await load();return;
 }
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
 if(!confirm("All required main videos are ready. Confirm that you have reviewed the rights declaration and approve publishing this title?"))return;
 const b=await db.from("titles").update({status:"published",published_at:new Date().toISOString()}).eq("id",license.title_id);
 if(b.error)return toast("Publish failed: "+b.error.message);
 toast("Title published.");await load();
}async function tmdbRequest(endpoint,params={}){const url=new URL(TMDB_PROXY);url.searchParams.set("endpoint",endpoint);for(const[k,v]of Object.entries(params))if(v!==undefined&&v!==null&&v!=="")url.searchParams.set(k,String(v));const response=await fetch(url);const payload=await response.json().catch(()=>({}));if(!response.ok)throw Error(payload.error||"TMDB request failed ("+response.status+").");return payload}
async function searchTMDB(){const q=$("tmdbSearch").value.trim();if(!q)return toast("Enter a title to search.");const status=$("tmdbSearchStatus"),results=$("tmdbResults"),button=$("tmdbSearchButton");button.disabled=true;status.textContent="Searching TMDB…";results.replaceChildren();try{const payload=await tmdbRequest("search/multi",{query:q,include_adult:"false",language:"en-US",page:"1"});const items=(payload.results||[]).filter(x=>x.media_type==="movie"||x.media_type==="tv").slice(0,10);if(!items.length){status.textContent="No matching movies or series found.";return}status.textContent="Choose a result to fetch only its description and artwork. All catalogue details remain under Novex control.";for(const item of items){const b=document.createElement("button");b.type="button";b.className="outline tmdb-result";const img=document.createElement("img");img.alt="";img.loading="lazy";img.src=item.poster_path?"https://image.tmdb.org/t/p/w92"+item.poster_path:"";const wrap=document.createElement("span");const name=document.createElement("b");name.textContent=item.title||item.name||"Untitled";const meta=document.createElement("small");meta.textContent="Artwork and description only";wrap.append(name,meta);b.append(img,wrap);b.addEventListener("click",()=>selectTMDB(item));results.append(b)}}catch(error){status.textContent=error.message;toast(error.message)}finally{button.disabled=false}}
async function selectTMDB(item){
 const media=item.media_type==="tv"?"tv":"movie",status=$("tmdbSearchStatus");status.textContent="Fetching description and artwork from TMDB…";document.querySelectorAll(".tmdb-result").forEach(b=>b.disabled=true);
 try{const detail=await tmdbRequest(media+"/"+Number(item.id),{language:"en-US"});const poster=detail.poster_path||item.poster_path||"",backdrop=detail.backdrop_path||item.backdrop_path||"",form=$("form").elements;
 form.description.value=detail.overview||item.overview||form.description.value||"";form.tmdb_id.value=String(detail.id||item.id||"");form.tmdb_media_type.value=media;form.tmdb_poster_path.value=poster;form.tmdb_backdrop_path.value=backdrop;if(form.tmdb_vote_average)form.tmdb_vote_average.value="";
 const preview=$("tmdbArtworkPreview");preview.replaceChildren();
 if(poster){const figure=document.createElement("figure"),img=document.createElement("img"),caption=document.createElement("figcaption");img.src="https://image.tmdb.org/t/p/w500"+poster;img.alt="TMDB poster";caption.textContent="Poster";figure.append(img,caption);preview.append(figure)}
 if(backdrop){const figure=document.createElement("figure"),img=document.createElement("img"),caption=document.createElement("figcaption");img.src="https://image.tmdb.org/t/p/w780"+backdrop;img.alt="TMDB backdrop";caption.textContent="Backdrop";figure.append(img,caption);preview.append(figure)}
 status.textContent="TMDB supplied the description and artwork only. Enter and manage the title, type, year, genre, language, rating, seasons and episodes yourself.";toast("TMDB description and artwork loaded.");
 }catch(error){status.textContent="Could not load TMDB description and artwork: "+error.message;toast(error.message)}finally{document.querySelectorAll(".tmdb-result").forEach(b=>b.disabled=false)}
}
$("tmdbSearchButton").onclick=searchTMDB;$("tmdbSearch").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();searchTMDB()}});$("add").onclick=()=>$("formPanel").hidden=false;$("close").onclick=()=>$("formPanel").hidden=true;$("search").oninput=renderTitles;if($("minimumRatings"))$("minimumRatings").oninput=renderRatingQueues;if($("refreshOffers"))$("refreshOffers").onclick=load;if($("offerForm"))$("offerForm").onsubmit=async e=>{e.preventDefault();const titleId=$("offerTitle").value,start=$("offerStarts").value,end=$("offerEnds").value,label=$("offerLabel").value.trim();if(!titleId||!start||!end)return toast("Choose a title and both offer dates.");const startsAt=new Date(start+"+02:00"),endsAt=new Date(end+"+02:00");if(!Number.isFinite(startsAt.getTime())||!Number.isFinite(endsAt.getTime())||endsAt<=startsAt)return toast("The end time must be later than the start time.");const title=titles.find(t=>t.id===titleId);if(!title||title.status!=="published")return toast("Only published titles can have a free offer.");$("offerSave").disabled=true;const row={title_id:titleId,label,starts_at:startsAt.toISOString(),ends_at:endsAt.toISOString(),enabled:true,created_by:user.id};const result=await db.from("limited_time_free_offers").upsert(row,{onConflict:"title_id"});$("offerSave").disabled=false;if(result.error)return toast("Offer could not be saved: "+result.error.message);toast("Limited-time free offer saved.");form.reset();$("offerLabel").value="Limited-Time Free";await load()};$("checkUploadStatus").onclick=startUploadStatusPolling;if($("analyticsWindow"))$("analyticsWindow").onchange=loadAnalytics;if($("refreshAnalytics"))$("refreshAnalytics").onclick=loadAnalytics;$("uploadTitle").addEventListener("change",populateUploadEpisodes);
$("episodeTitle").addEventListener("change",async()=>{
 const titleId=$("episodeTitle").value,uploadTitle=$("uploadTitle");
 if(uploadTitle&&Array.from(uploadTitle.options).some(option=>option.value===titleId))uploadTitle.value=titleId;
 await renderEpisodeManager();await populateUploadEpisodes();
});
$("seasonSelect").addEventListener("change",renderEpisodeManager);
$("refreshEpisodeStudio")?.addEventListener("click",async()=>{const button=$("refreshEpisodeStudio");button.disabled=true;try{await load();await renderEpisodeManager();toast("Series and episode catalogue refreshed.");}catch(error){toast("Refresh failed: "+error.message);}finally{button.disabled=false;}});
$("createFirstSeason")?.addEventListener("click",async()=>{
 const titleId=$("episodeTitle").value;if(!titleId)return toast("Choose a series first.");
 const button=$("createFirstSeason");button.disabled=true;
 try{
  const countText=prompt("How many episode slots should Season 1 contain?","13");if(countText===null)return;
  const episodeCount=Number(countText);if(!Number.isInteger(episodeCount)||episodeCount<1||episodeCount>300)return toast("Enter an episode count from 1 to 300.");
  const result=await db.from("seasons").insert({title_id:titleId,season_number:1,name:null,description:null,release_year:null}).select("id").single();
  if(result.error)throw result.error;
  const slots=Array.from({length:episodeCount},(_,i)=>({season_id:result.data.id,episode_number:i+1,title:"Episode "+(i+1)}));
  const inserted=await db.from("episodes").insert(slots);if(inserted.error){await db.from("seasons").delete().eq("id",result.data.id);throw inserted.error;}
  await renderEpisodeManager();$("seasonSelect").value=result.data.id;await renderEpisodeManager();
  toast("Season 1 created with "+episodeCount+" episode slots.");
 }catch(error){
  toast(error.message?.includes("seasons_title_id_season_number_key")?"Season 1 already exists. Refresh the season list.":"Could not create Season 1: "+error.message);
 }finally{button.disabled=false}
});
$("addSeason").addEventListener("click",async()=>{
 const titleId=$("episodeTitle").value,rawNumber=$("seasonNumber").value.trim(),number=Number(rawNumber),name=$("seasonName").value.trim(),description=$("seasonDescription")?.value.trim()||"",yearText=$("seasonYear")?.value.trim()||"",year=yearText?Number(yearText):null,countText=$("seasonEpisodeCount").value.trim(),episodeCount=Number(countText);
 if(!titleId||!rawNumber||!Number.isInteger(number)||number<0)return toast("Choose a series and enter a whole season number of 0 or higher.");if(!countText||!Number.isInteger(episodeCount)||episodeCount<1||episodeCount>300)return toast("Enter an episode count from 1 to 300.");if(year!==null&&(!Number.isInteger(year)||year<1888||year>2100))return toast("Enter a valid season release year.");
 const button=$("addSeason");button.disabled=true;
 try{
  const result=await db.from("seasons").insert({title_id:titleId,season_number:number,name:name||null,description:description||null,release_year:year}).select("id").single();
  if(result.error)throw result.error;
  const slots=Array.from({length:episodeCount},(_,i)=>({season_id:result.data.id,episode_number:i+1,title:"Episode "+(i+1)}));
  const inserted=await db.from("episodes").insert(slots);if(inserted.error){await db.from("seasons").delete().eq("id",result.data.id);throw inserted.error;}
  $("seasonNumber").value="";$("seasonEpisodeCount").value="";$("seasonName").value="";if($("seasonDescription"))$("seasonDescription").value="";if($("seasonYear"))$("seasonYear").value="";await renderEpisodeManager();if($("seasonSelect"))$("seasonSelect").value=result.data.id;await renderEpisodeManager();await populateBulkSeasons();$("bulkSeason").value=result.data.id;renderBulkQueue();toast("Season added with "+episodeCount+" episode slots.");
 }catch(error){
  if(error.code==="42501"||/row-level security/i.test(error.message||"")){
   const profile=await db.from("profiles").select("role").eq("id",user.id).maybeSingle();
   const membership=await db.from("novex_team_members").select("role,is_active").eq("user_id",user.id);
   const profileRole=profile.data?.role||"unavailable";
   const activeRoles=(membership.data||[]).filter(x=>x.is_active).map(x=>x.role).join(", ")||"none";
   toast("Season permission diagnostic — profile: "+profileRole+"; active team roles: "+activeRoles+". Sign out and back in, then retry. If it still fails, send me this exact message.");
  }else if(error.code==="23505"||error.message?.includes("seasons_title_id_season_number_key"))toast("That season number already exists for this title.");else toast("Season could not be added: "+error.message);
 }
 finally{button.disabled=false}
});
$("addEpisode").addEventListener("click",async()=>{
 const titleId=$("episodeTitle").value,seasonId=$("seasonSelect").value,number=Number($("episodeNumber").value),name=$("episodeName").value.trim(),description=$("episodeDescription").value.trim(),runtimeText=$("episodeRuntime").value.trim(),runtime=runtimeText?Number(runtimeText):null;
 if(!titleId||!seasonId||!Number.isInteger(number)||number<1||!name)return toast("Choose a series and season, then enter an episode number and title.");
 if(runtime!==null&&(!Number.isFinite(runtime)||runtime<=0||runtime>600))return toast("Runtime must be between 1 and 600 minutes.");
 const button=$("addEpisode");button.disabled=true;
 try{
  const parent=await db.from("seasons").select("id,title_id").eq("id",seasonId).eq("title_id",titleId).maybeSingle();
  if(parent.error)throw parent.error;if(!parent.data)throw new Error("The selected season does not belong to this series. Refresh the season list and try again.");
  const row={season_id:seasonId,episode_number:number,title:name,description:description||null,runtime_seconds:runtime===null?null:Math.round(runtime*60)};
  const result=await db.from("episodes").insert(row).select("id").single();if(result.error)throw result.error;
  $("episodeNumber").value="";$("episodeName").value="";$("episodeDescription").value="";$("episodeRuntime").value="";
  const uploadTitle=$("uploadTitle");if(uploadTitle&&Array.from(uploadTitle.options).some(option=>option.value===titleId)){uploadTitle.value=titleId;await populateUploadEpisodes();if($("uploadEpisode"))$("uploadEpisode").value=result.data.id;}
  toast("Episode added and selected in the upload panel. Choose its video file above.");await renderEpisodeManager();
 }catch(error){toast(error.code==="23505"||error.message?.includes("episodes_season_id_episode_number_key")?"That episode number already exists in this season.":"Episode could not be added: "+error.message)}
 finally{button.disabled=false}
});
async function uploadAuthFetch(url,options={}){
 const headers=new Headers(options.headers||{});
 let response=await fetch(url,{...options,headers});
 if(response.status!==401)return response;
 const refreshed=await db.auth.refreshSession();
 const freshToken=refreshed.data?.session?.access_token;
 if(refreshed.error||!freshToken)return response;
 headers.set("Authorization","Bearer "+freshToken);
 return fetch(url,{...options,headers});
}
function putR2PartWithProgress(url,token,chunk,onProgress){
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();
  xhr.open("PUT",url,true);
  xhr.setRequestHeader("Authorization","Bearer "+token);
  xhr.setRequestHeader("Content-Type","application/octet-stream");
  xhr.upload.onprogress=event=>{if(event.lengthComputable)onProgress(event.loaded,event.total)};
  xhr.onerror=()=>reject(new Error("Network connection interrupted while sending this part."));
  xhr.onabort=()=>reject(new Error("Upload request was cancelled."));
  xhr.onload=()=>{
   let payload={};try{payload=JSON.parse(xhr.responseText||"{}")}catch{}
   if(xhr.status<200||xhr.status>=300){const error=new Error(payload.error||"R2 rejected this part (HTTP "+xhr.status+").");error.status=xhr.status;return reject(error);}
   resolve(payload);
  };
  xhr.send(chunk);
 });
}
function formatUploadBytes(bytes){
 const value=Math.max(0,Number(bytes)||0);
 if(value>=1024*1024*1024)return (value/1024/1024/1024).toFixed(2)+" GB";
 if(value>=1024*1024)return (value/1024/1024).toFixed(1)+" MB";
 return (value/1024).toFixed(0)+" KB";
}
function formatUploadEta(seconds){
 if(!Number.isFinite(seconds)||seconds<0)return "calculating…";
 if(seconds<60)return Math.ceil(seconds)+"s left";
 const minutes=Math.floor(seconds/60),remaining=Math.ceil(seconds%60);
 return minutes+"m "+remaining+"s left";
}
async function uploadVideoFile(file,recovery=null,overrides={}){
 const titleId=overrides.titleId||recovery?.titleId||$("uploadTitle").value;
 const assetKind=overrides.assetKind||recovery?.assetKind||$("assetKind").value;
 const provider=recovery?.provider||$("uploadProvider")?.value||"cloudflare_stream";
 const selectedTitle=titles.find(t=>t.id===titleId);
 const episodeId=overrides.episodeId!==undefined?overrides.episodeId:(recovery?.episodeId||$("uploadEpisode")?.value||"");
 if(!file||!titleId)throw new Error("Choose a title and video file first.");
 if(["series","anime"].includes(selectedTitle?.content_type)&&assetKind==="main"&&!episodeId)throw new Error("Choose the episode this main video belongs to.");
 if(file.size>MAX_UPLOAD_BYTES)throw new Error("The video must be 1 GB or smaller.");
 if(file.size<1)throw new Error("The selected file is empty.");
 if(!/\.mp4$/i.test(file.name))throw new Error("Novex R2 uploads accept MP4 video files only. Convert this video to MP4, then upload it again.");
 const{data,error}=await db.auth.getSession();if(error||!data.session)throw new Error("Your session expired. Sign in again.");
 let token=data.session.access_token;
 $("uploadSubmit").disabled=true;$("resumeUpload").disabled=true;$("mediaProgress").hidden=false;
 $("mediaStatus").textContent=recovery?"Checking the saved upload…":"Preparing secure upload…";
 let saved=recovery;
 try{
  if(provider==="cloudflare_r2"){
   if(!/\.mp4$/i.test(file.name))throw new Error("R2 uploads currently accept MP4 files only.");
   if(saved&&(file.name!==saved.fileName||file.size!==saved.fileSize||file.lastModified!==saved.fileLastModified))throw new Error("Select the exact same video file you originally uploaded.");
   if(!saved){
    const started=await uploadAuthFetch(MEDIA_API+"/v1/admin/uploads",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({title_id:titleId,asset_kind:assetKind,provider:"cloudflare_r2",...(episodeId?{episode_id:episodeId}:{})})});
    const startData=await started.json().catch(()=>({}));if(!started.ok)throw new Error(startData.error||"Could not prepare R2 upload.");
    const init=await uploadAuthFetch(startData.upload_endpoint,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({file_size_bytes:file.size,mime_type:"video/mp4",file_name:file.name})});
    const initData=await init.json().catch(()=>({}));if(!init.ok)throw new Error(initData.error||"R2 could not initialize the multipart upload.");
    saved={provider:"cloudflare_r2",jobId:startData.job_id,uploadId:initData.upload_id,objectKey:initData.object_key,partSize:initData.part_size_bytes,parts:[],titleId,episodeId,assetKind,fileName:file.name,fileSize:file.size,fileLastModified:file.lastModified,savedAt:new Date().toISOString()};
    localStorage.setItem("novex_upload_recovery_v1",JSON.stringify(saved));
   }
   activeUploadJobId=saved.jobId;$("checkUploadStatus").hidden=false;
   const partSize=Number(saved.partSize||50*1024*1024),partCount=Math.ceil(file.size/partSize),receipts=new Map((saved.parts||[]).map(p=>[Number(p.partNumber),p]));
   const uploadStartedAt=Date.now();let sessionTransferredBytes=0;
   const completedBytes=()=>Array.from(receipts.keys()).reduce((sum,n)=>sum+Math.min(partSize,file.size-(n-1)*partSize),0);
   for(let partNumber=1;partNumber<=partCount;partNumber++){
    if(receipts.has(partNumber))continue;
    const begin=(partNumber-1)*partSize,chunk=file.slice(begin,Math.min(begin+partSize,file.size));
    let receipt=null,lastError=null;
    for(let attempt=0;attempt<4;attempt++){
     try{
      receipt=await putR2PartWithProgress(
       MEDIA_API+"/v1/admin/uploads/"+encodeURIComponent(saved.jobId)+"/r2/part?part_number="+partNumber,
       token,chunk,(loaded,total)=>{
        const done=completedBytes(),transferred=Math.min(total,loaded),overall=Math.min(file.size,done+transferred);
        const pct=Math.min(99,Math.floor(overall/file.size*100));
        const elapsed=Math.max(0.5,(Date.now()-uploadStartedAt)/1000);
        const speed=(sessionTransferredBytes+transferred)/elapsed;
        const remaining=Math.max(0,file.size-overall);
        const eta=speed>0?remaining/speed:NaN;
        $("mediaProgress").value=pct;
        $("mediaStatus").textContent="Uploading to R2 · "+pct+"% · Part "+partNumber+"/"+partCount+" · "+formatUploadBytes(transferred)+" / "+formatUploadBytes(total)+" · "+formatUploadBytes(speed)+"/s · "+formatUploadEta(eta)+(attempt>0?" · Retry "+(attempt+1)+"/4":"");
       }
      );
      break;
     }catch(error){
      lastError=error;
      console.warn("[Novex R2 upload] Part "+partNumber+" attempt "+(attempt+1)+"/4 failed:",error);
      if(error.status===401){const refreshed=await db.auth.refreshSession();const freshToken=refreshed.data?.session?.access_token;if(freshToken)token=freshToken;else throw new Error("Your admin session expired during upload. Sign in again, then resume this same file.");}
      if(attempt<3){
       $("mediaStatus").textContent="Connection issue on part "+partNumber+"/"+partCount+". Retrying "+(attempt+2)+"/4…";
       await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)));
      }
     }
    }
    if(!receipt)throw new Error("R2 upload stopped at part "+partNumber+"/"+partCount+" after 4 attempts. "+(lastError?.message||"Check your connection and resume with the same MP4 file."));
    sessionTransferredBytes+=chunk.size;receipts.set(partNumber,receipt);saved.parts=Array.from(receipts.values()).sort((a,b)=>a.partNumber-b.partNumber);localStorage.setItem("novex_upload_recovery_v1",JSON.stringify(saved));
    const pct=Math.min(99,Math.floor(completedBytes()/file.size*100));$("mediaProgress").value=pct;$("mediaStatus").textContent="Part "+partNumber+"/"+partCount+" saved securely to R2 · "+pct+"% complete.";
   }
   const complete=await uploadAuthFetch(MEDIA_API+"/v1/admin/uploads/"+encodeURIComponent(saved.jobId)+"/r2/complete",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({parts:saved.parts})});
   const completed=await complete.json().catch(()=>({}));if(!complete.ok)throw new Error(completed.error||"R2 could not complete the video upload.");
   localStorage.removeItem("novex_upload_recovery_v1");$("resumeUpload").hidden=true;$("mediaProgress").value=100;$("mediaStatus").textContent=completed.video?.adaptive_streaming?"Video stored in R2. Adaptive HLS encoding has started; the original MP4 remains available.":"Video stored in R2. Original MP4 is ready to play. Adaptive HLS encoding is not enabled for R2 uploads.";toast(completed.video?.adaptive_streaming?"Upload complete. Adaptive encoding started.":"Upload complete. Original MP4 is ready.");startUploadStatusPolling(saved.jobId);return;
  }
  if(!saved){
   const started=await fetch(MEDIA_API+"/v1/admin/uploads",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({title_id:titleId,asset_kind:assetKind,provider:"cloudflare_stream",...(episodeId?{episode_id:episodeId}:{})})});
   const startData=await started.json().catch(()=>({}));if(!started.ok)throw new Error(startData.error||"Could not prepare upload.");
   const uploadUrlResponse=await fetch(startData.upload_endpoint,{method:"POST",headers:{Authorization:"Bearer "+token,"Tus-Resumable":"1.0.0","Upload-Length":String(file.size)}});
   if(!uploadUrlResponse.ok){const detail=await uploadUrlResponse.json().catch(()=>({}));throw new Error(detail.error||"Cloudflare Stream could not prepare the upload.");}
   const uploadUrl=uploadUrlResponse.headers.get("Location");if(!uploadUrl)throw new Error("Cloudflare Stream did not return a resumable upload URL.");
   saved={provider:"cloudflare_stream",jobId:startData.job_id,uploadUrl,titleId,episodeId,assetKind,fileName:file.name,fileSize:file.size,fileLastModified:file.lastModified,savedAt:new Date().toISOString()};
   localStorage.setItem("novex_upload_recovery_v1",JSON.stringify(saved));
  }else{
   if(file.name!==saved.fileName||file.size!==saved.fileSize||file.lastModified!==saved.fileLastModified)throw new Error("Select the exact same video file you originally uploaded. The saved upload has not been changed.");
   if(!$("uploadTitle").querySelector('option[value="'+CSS.escape(saved.titleId)+'"]'))throw new Error("The saved upload title is no longer available in this dashboard.");
   $("uploadTitle").value=saved.titleId;$("assetKind").value=saved.assetKind;
   if($("uploadEpisode")){$("uploadEpisode").value=saved.episodeId||"";}
  }
  activeUploadJobId=saved.jobId;
  $("checkUploadStatus").hidden=false;
  let head=await fetch(saved.uploadUrl,{method:"HEAD",headers:{"Tus-Resumable":"1.0.0"}});
  if(!head.ok)throw new Error("The saved Stream upload session is unavailable or expired. Check processing status before starting a new upload.");
  let offset=Number(head.headers.get("Upload-Offset"));
  if(!Number.isSafeInteger(offset)||offset<0||offset>file.size)throw new Error("Stream returned an invalid saved upload offset.");
  const chunkSize=50*1024*1024;
  const report=()=>{const pct=Math.min(100,Math.round(offset/file.size*100));$("mediaProgress").value=pct;$("mediaStatus").textContent="Uploading to Cloudflare Stream… "+pct+"%";};
  report();
  while(offset<file.size){
   const chunkStart=offset,chunk=file.slice(offset,Math.min(offset+chunkSize,file.size));let sent=false,lastError=null;
   for(let attempt=0;attempt<4&&!sent;attempt++){
    try{
     const patch=await fetch(saved.uploadUrl,{method:"PATCH",headers:{"Tus-Resumable":"1.0.0","Upload-Offset":String(offset),"Content-Type":"application/offset+octet-stream"},body:chunk});
     if(!patch.ok)throw new Error("Stream rejected an upload chunk ("+patch.status+").");
     const next=Number(patch.headers.get("Upload-Offset"));if(!Number.isSafeInteger(next)||next<=offset||next>file.size)throw new Error("Cloudflare Stream returned an invalid upload offset.");
     offset=next;sent=true;report();
    }catch(err){
     lastError=err;
     if(attempt<3){await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)));try{const check=await fetch(saved.uploadUrl,{method:"HEAD",headers:{"Tus-Resumable":"1.0.0"}});if(check.ok){const actual=Number(check.headers.get("Upload-Offset"));if(Number.isSafeInteger(actual)&&actual>=0&&actual<=file.size){offset=actual;report();if(offset>chunkStart)sent=true;if(offset>=file.size){sent=true;break;}}}}catch{}}
    }
   }
   if(!sent)throw lastError||new Error("Upload could not continue.");
  }
  if(offset!==file.size)throw new Error("Upload ended before the full video was transferred.");
  localStorage.removeItem("novex_upload_recovery_v1");
  $("resumeUpload").hidden=true;$("mediaStatus").textContent="Upload received by Stream. Video encoding is now pending.";
  $("mediaProgress").value=100;toast("Video uploaded. Processing has started; English subtitles will be generated automatically when ready.");startUploadStatusPolling();
 }catch(err){
  let message=err.message||"Upload failed.";
  if(provider==="cloudflare_r2"&&saved?.jobId){
   $("mediaStatus").textContent="Upload failed. Aborting incomplete R2 upload…";
   try{const cleanup=await fetch(MEDIA_API+"/v1/admin/uploads/"+encodeURIComponent(saved.jobId)+"/r2/cancel",{method:"DELETE",headers:{Authorization:"Bearer "+token}});const result=await cleanup.json().catch(()=>({}));
    if(cleanup.ok&&result.cancelled){localStorage.removeItem("novex_upload_recovery_v1");$("resumeUpload").hidden=true;message+=" The incomplete R2 upload was aborted and its temporary records were removed."}
    else message+=" R2 cleanup needs attention: "+(result.error||"could not confirm abort")+". Keep the recovery record and contact an administrator.";
   }catch(cleanupError){message+=" R2 cleanup could not be confirmed. Keep the recovery record and retry cleanup."}
  }
  $("mediaStatus").textContent=message;toast(message);throw new Error(message);
 }
 finally{$("uploadSubmit").disabled=false;$("resumeUpload").disabled=false;}
}
$("mediaUploadForm").onsubmit=async e=>{
 e.preventDefault();const file=$("videoFile").files?.[0];if(!file)return toast("Choose a video file first.");
 try{await uploadVideoFile(file)}catch{}
};
let bulkEpisodeRows=[];
let bulkFiles=[];
async function loadBulkEpisodeOptions(){
 const titleId=$("uploadTitle").value,title=titles.find(t=>t.id===titleId);
 if(!title||!["series","anime"].includes(title.content_type)){bulkEpisodeRows=[];return}
 const seasons=await db.from("seasons").select("id,season_number,name").eq("title_id",titleId).order("season_number");
 if(seasons.error)throw seasons.error;
 const seasonRows=seasons.data||[],seasonMap=new Map(seasonRows.map(s=>[s.id,s]));
 if(!seasonRows.length){bulkEpisodeRows=[];return}
 const result=await db.from("episodes").select("id,season_id,episode_number,title").in("season_id",seasonRows.map(s=>s.id));
 if(result.error)throw result.error;
 bulkEpisodeRows=(result.data||[]).map(ep=>({...ep,season_number:seasonMap.get(ep.season_id)?.season_number??0})).sort((a,b)=>a.season_number-b.season_number||a.episode_number-b.episode_number);
}
function parseBulkEpisodeFile(fileName){
 const stem=fileName.replace(/\.[^.]+$/,"");
 let m=stem.match(/(?:^|[^a-z0-9])s(\d{1,2})[ ._-]*e(\d{1,3})(?:[^0-9]|$)/i);
 if(m)return {season_number:Number(m[1]),episode_number:Number(m[2])};
 m=stem.match(/(?:^|[^0-9])(\d{1,2})x(\d{1,3})(?:[^0-9]|$)/i);
 if(m)return {season_number:Number(m[1]),episode_number:Number(m[2])};
 m=stem.match(/(?:^|[^a-z0-9])(?:episode|ep|e)[ ._-]*(\d{1,3})(?:[^0-9]|$)/i);
 if(m)return {season_number:1,episode_number:Number(m[1])};
 return null;
}
function episodeLabel(fileName){const p=parseBulkEpisodeFile(fileName);return p?"S"+String(p.season_number).padStart(2,"0")+" E"+String(p.episode_number).padStart(2,"0"):"Episode number not detected"}
async function ensureBulkEpisodeRecords(titleId,files,selectedSeasonId){
 if(!selectedSeasonId)throw new Error("Choose a season first, or create one using Add season.");
 const seasonsResult=await db.from("seasons").select("id,season_number").eq("title_id",titleId);
 if(seasonsResult.error)throw new Error("Could not load seasons: "+seasonsResult.error.message);
 const seasons=seasonsResult.data||[],selected=seasons.find(x=>x.id===selectedSeasonId);
 if(!selected)throw new Error("The selected season no longer exists. Refresh the season list.");
 const episodesResult=await db.from("episodes").select("id,season_id,episode_number,title").in("season_id",seasons.map(x=>x.id));
 if(episodesResult.error)throw new Error("Could not load existing episodes: "+episodesResult.error.message);
 const existingAssets=await db.from("video_assets").select("id,episode_id,provider,processing_status,is_primary,created_at").eq("title_id",titleId).eq("asset_kind","main");
 if(existingAssets.error)throw new Error("Could not check existing episode uploads: "+existingAssets.error.message);
 const episodeMap=new Map((episodesResult.data||[]).map(e=>[e.season_id+":"+Number(e.episode_number),e]));
 const uploaded=new Map();
 for(const a of existingAssets.data||[]){if(!a.episode_id)continue;const prev=uploaded.get(a.episode_id)||[];prev.push(a);uploaded.set(a.episode_id,prev);}
 const used=new Set(),parsed=[];
 for(const file of files){
  const detected=parseBulkEpisodeFile(file.name);
  const seasonNumber=detected?.season_number||selected.season_number;
  const targetSeason=seasons.find(x=>Number(x.season_number)===Number(seasonNumber));
  if(!targetSeason)throw new Error("The filename "+file.name+" targets Season "+seasonNumber+", but that season does not exist. Create it or rename the file.");
  let episodeNumber=detected?.episode_number;
  if(!episodeNumber){const available=[...episodeMap.values()].filter(e=>e.season_id===targetSeason.id&&!uploaded.has(e.id)&&!used.has(targetSeason.id+":"+Number(e.episode_number))).sort((x,y)=>Number(x.episode_number)-Number(y.episode_number));if(available.length)episodeNumber=Number(available[0].episode_number);else{const usedNumbers=[...episodeMap.values()].filter(e=>e.season_id===targetSeason.id).map(e=>Number(e.episode_number));episodeNumber=Math.max(0,...usedNumbers)+1;while(used.has(targetSeason.id+":"+episodeNumber))episodeNumber++;}}
  const key=targetSeason.id+":"+episodeNumber;
  if(used.has(key))throw new Error("Two files target Season "+seasonNumber+" Episode "+episodeNumber+". Rename the files so each episode number is unique.");
  used.add(key);
  let ep=episodeMap.get(key);
  if(!ep){
   const ins=await db.from("episodes").insert({season_id:targetSeason.id,episode_number:episodeNumber,title:"Episode "+episodeNumber,description:null,runtime_seconds:null}).select("id,title,episode_number,season_id").single();
   if(ins.error){if(ins.error.code!=="23505")throw new Error("Could not create Season "+seasonNumber+" Episode "+episodeNumber+": "+ins.error.message);const q=await db.from("episodes").select("id,title,episode_number,season_id").eq("season_id",targetSeason.id).eq("episode_number",episodeNumber).single();if(q.error)throw q.error;ep=q.data;}else ep=ins.data;
   episodeMap.set(key,ep);
  }
  const prior=uploaded.get(ep.id)||[];
  const ready=prior.some(a=>a.processing_status==="ready"&&a.is_primary!==false);
  parsed.push({file,episode:{season_number:seasonNumber,episode_number:episodeNumber},episodeId:ep.id,alreadyUploaded:ready,existingAssetIds:prior.filter(a=>a.provider==="cloudflare_r2").map(a=>a.id)});
 }
 return parsed;
}

function renderBulkQueue(){
 const target=$("bulkQueue"),summary=$("bulkSummary"),button=$("startBulkUpload");if(!target)return;
 if(!bulkFiles.length){target.innerHTML="<p class='muted'>No files selected yet.</p>";summary.textContent="0 files queued";button.disabled=true;return}
 const episodic=["series","anime"].includes(titles.find(t=>t.id===$("uploadTitle").value)?.content_type),kind=$("assetKind").value,selectedSeason=$("bulkSeason")?.selectedOptions?.[0]?.textContent||"Selected season";target.replaceChildren();
 bulkFiles.forEach((file,index)=>{const row=document.createElement("div");row.className="bulk-upload-row";row.dataset.index=String(index);const info=document.createElement("div");info.className="bulk-file-info";const name=document.createElement("b");name.textContent=file.name;const size=document.createElement("small");size.textContent=(file.size/1024/1024).toFixed(1)+" MB";info.append(name,size);row.append(info);
 if(episodic&&kind==="main"){const match=document.createElement("small");match.className="bulk-auto-match";const p=parseBulkEpisodeFile(file.name);match.textContent=p?"Auto-link · "+selectedSeason+" · Episode "+p.episode_number:"Auto-number next episode in "+selectedSeason;row.append(match)}else{const note=document.createElement("small");note.className="muted";note.textContent=episodic?"Episode link not required for this asset type":"Selected title will be used";row.append(note)}
 const state=document.createElement("span");state.className="bulk-file-state";state.textContent="Queued";row.append(state);const remove=document.createElement("button");remove.type="button";remove.className="outline bulk-remove";remove.textContent="Remove";remove.addEventListener("click",()=>{bulkFiles.splice(index,1);renderBulkQueue()});row.append(remove);target.append(row)});
 summary.textContent=bulkFiles.length+" files queued · automatic episode creation";button.disabled=!bulkFiles.length;
}
$("bulkVideoFiles").addEventListener("change",async e=>{
 bulkFiles=Array.from(e.target.files||[]);
 try{await refreshUploadMode();renderBulkQueue()}catch(error){toast("Could not load episode list: "+error.message)}
});
$("uploadTitle").addEventListener("change",async()=>{
 try{await refreshUploadMode();renderBulkQueue()}catch(error){toast("Could not refresh bulk episode list: "+error.message)}
});
$("assetKind").addEventListener("change",renderBulkQueue);
$("bulkSeason").addEventListener("change",renderBulkQueue);
$("addSeasonFromUpload").onclick=()=>{const card=$("seasonNumber");card?.scrollIntoView({behavior:"smooth",block:"center"});$("seasonNumber")?.focus();toast("Create the season in the Season & Episode Studio, then return here.");};
$("uploadAnotherEpisode").onclick=()=>{$("anotherEpisodeFile").click()};
$("anotherEpisodeFile").addEventListener("change",e=>{const file=e.target.files?.[0];if(file){bulkFiles.push(file);renderBulkQueue();}e.target.value="";});

$("startBulkUpload").onclick=async()=>{
 const titleId=$("uploadTitle").value,assetKind=$("assetKind").value,title=titles.find(t=>t.id===titleId);
 if(!bulkFiles.length||!title)return toast("Choose a title and at least one file.");
 if(!["series","anime"].includes(title.content_type))return toast("Use the standard movie upload form for movies.");
 if(bulkFiles.some(file=>!file||file.size<1||file.size>MAX_UPLOAD_BYTES||!/\.mp4$/i.test(file.name)))return toast("Every queued episode must be a valid MP4 file no larger than 1 GB. Remove unsupported files before creating episodes or uploading.");
 
 const rows=[...$("bulkQueue").querySelectorAll(".bulk-upload-row")];
 let autoEpisodes=[];
 if(assetKind==="main"){try{autoEpisodes=await ensureBulkEpisodeRecords(titleId,bulkFiles,$("bulkSeason").value);await loadBulkEpisodeOptions();await populateBulkSeasons();}catch(error){return toast(error.message)}}
 const tasks=rows.map((row,index)=>({file:bulkFiles[index],episodeId:assetKind==="main"?(autoEpisodes[index]?.episodeId||""):"",alreadyUploaded:Boolean(autoEpisodes[index]?.alreadyUploaded),row}));
 if(tasks.some(task=>task.file.size>MAX_UPLOAD_BYTES))return toast("Each video must be 1 GB or smaller. Remove oversized files first.");
 if(tasks.some(task=>task.file.size<1||! /\.(mp4|mkv|mov|avi|flv|ts|ps|mxf|lxf|gxf|3gp|webm|mpg|mpeg|qt)$/i.test(task.file.name)))return toast("One or more files are empty or use an unsupported video format.");
 if(new Set(tasks.map(t=>t.episodeId).filter(Boolean)).size!==tasks.filter(t=>t.episodeId).length)return toast("Each file must be assigned to a different episode.");
 const button=$("startBulkUpload");button.disabled=true;button.textContent="Uploading queue…";
 let completed=0,failed=0,attempted=0;
 let savedRecovery=null;try{savedRecovery=JSON.parse(localStorage.getItem("novex_upload_recovery_v1")||"null")}catch{}
 for(let i=0;i<tasks.length;i++){
  const task=tasks[i],state=task.row.querySelector(".bulk-file-state");
  if(task.row.dataset.status==="uploaded"){completed++;continue}
  if(task.alreadyUploaded){if(assetKind==="main"&&task.episodeId&&title.status==="published"){const published=await db.from("episodes").update({is_published:true}).eq("id",task.episodeId).select("id").maybeSingle();if(published.error||!published.data){failed++;task.row.dataset.status="failed";state.textContent="Ready video found, but availability update failed";task.row.classList.add("is-failed");continue;}}completed++;task.row.dataset.status="uploaded";state.textContent="Already uploaded · ready";task.row.classList.remove("is-uploading","is-failed");task.row.classList.add("is-complete");continue}
  attempted++;state.textContent="Uploading…";task.row.classList.add("is-uploading");
  $("mediaStatus").textContent="Bulk upload "+(i+1)+" of "+tasks.length+": "+task.file.name;
  const matchesRecovery=savedRecovery&&savedRecovery.fileName===task.file.name&&savedRecovery.fileSize===task.file.size&&savedRecovery.fileLastModified===task.file.lastModified&&savedRecovery.titleId===titleId&&savedRecovery.episodeId===task.episodeId&&savedRecovery.assetKind===assetKind;
  try{
   await uploadVideoFile(task.file,matchesRecovery?savedRecovery:null,{titleId,assetKind,episodeId:task.episodeId});
   if(assetKind==="main"&&task.episodeId&&title.status==="published"){const published=await db.from("episodes").update({is_published:true}).eq("id",task.episodeId).select("id").maybeSingle();if(published.error||!published.data)throw new Error("Video uploaded, but episode availability could not be activated: "+(published.error?.message||"episode update was not confirmed"));}
   completed++;task.row.dataset.status="uploaded";state.textContent="Uploaded · ready";task.row.classList.remove("is-uploading","is-failed");task.row.classList.add("is-complete");savedRecovery=null;
  }catch(error){
   failed++;task.row.dataset.status="failed";state.textContent="Failed · "+error.message;task.row.classList.remove("is-uploading");task.row.classList.add("is-failed");
   for(let pending=i+1;pending<tasks.length;pending++){const pendingState=tasks[pending].row.querySelector(".bulk-file-state");pendingState.textContent="Waiting · resume current file first";}
   break;
  }
 }
 button.disabled=tasks.every(task=>task.row.dataset.status==="uploaded");button.textContent="Upload all episodes";
 $("mediaStatus").textContent="Bulk queue finished: "+completed+" uploaded, "+failed+" failed. Stream encoding continues in the background.";
 toast("Bulk upload finished: "+completed+" uploaded, "+failed+" failed.");
 if(completed&&attempted)await renderUploadedAssets();
};

$("resumeUpload").onclick=async()=>{
 const file=$("videoFile").files?.[0];if(!file)return toast("Select the same video file first.");
 let saved;try{saved=JSON.parse(localStorage.getItem("novex_upload_recovery_v1")||"null")}catch{}
 if(!saved)return toast("There is no saved upload to resume.");
 try{await uploadVideoFile(file,saved)}catch{}
};
$("artworkUploadForm").onsubmit=async e=>{const form=e.currentTarget;e.preventDefault();const titleId=$("artworkTitle").value,kind=$("artworkKind").value,file=$("artworkFile").files?.[0];if(!titleId||!file)return toast("Choose a title and image file.");if(file.size>8*1024*1024)return toast("Artwork must be 8 MB or smaller.");const{data,error}=await db.auth.getSession();if(error||!data.session)return toast("Your session expired. Sign in again.");const button=$("artworkUploadButton");button.disabled=true;button.textContent="Uploading…";$("artworkStatus").textContent="Validating image and saving it to Novex artwork storage…";try{const body=new FormData();body.append("title_id",titleId);body.append("kind",kind);body.append("file",file);const response=await fetch(MEDIA_API+"/v1/admin/artwork",{method:"POST",headers:{Authorization:"Bearer "+data.session.access_token},body});const payload=await response.json().catch(()=>({}));if(!response.ok)throw Error(payload.error||"Artwork upload failed.");$("artworkStatus").textContent=(kind==="poster"?"Poster":"Hero banner")+" uploaded and attached successfully.";e.currentTarget.reset();await load();toast("Artwork saved. It will appear when the title is published.")}catch(error){$("artworkStatus").textContent=error.message;toast(error.message)}finally{button.disabled=false;button.textContent="Upload artwork"}};
$("form").onsubmit=async e=>{e.preventDefault();const form=e.currentTarget;if(titleCreateBusy)return;titleCreateBusy=true;const submit=form.querySelector('button[type="submit"]');if(submit)submit.disabled=true;try{const f=new FormData(form),title={title:f.get("title").trim(),content_type:f.get("type"),release_year:f.get("year")?Number(f.get("year")):null,genre:f.get("genre").trim()||null,original_language:f.get("language").trim()||null,maturity_rating:f.get("rating").trim()||null,runtime_seconds:f.get("runtime")?Number(f.get("runtime"))*60:null,is_premium:false,description:f.get("description").trim()||null,status:"draft",tmdb_id:f.get("tmdb_id")?Number(f.get("tmdb_id")):null,tmdb_media_type:f.get("tmdb_media_type")||null,tmdb_poster_path:f.get("tmdb_poster_path")||null,tmdb_backdrop_path:f.get("tmdb_backdrop_path")||null,tmdb_vote_average:f.get("tmdb_vote_average")?Number(f.get("tmdb_vote_average")):null,creator_id:user.id};const a=await db.from("titles").insert(title).select("id").single();if(a.error)throw new Error("Title could not be saved: "+a.error.message);const l={title_id:a.data.id,rights_holder:f.get("holder").trim(),license_type:f.get("license"),territory_codes:f.get("territories").split(",").map(x=>x.trim().toUpperCase()).filter(Boolean),evidence_reference:f.get("evidence").trim(),starts_at:f.get("starts")||null,ends_at:f.get("ends")||null,streaming_allowed:true,download_allowed:f.get("download_allowed")==="on",status:"pending"};const rights=await db.from("content_licenses").insert(l);if(rights.error){toast("Draft saved, but the rights record failed: "+rights.error.message);await load();return}form.reset();$("formPanel").hidden=true;toast("Draft and rights declaration saved.");await load()}catch(error){toast(error.message||"Could not save this title.")}finally{titleCreateBusy=false;if(submit)submit.disabled=false}};
async function loadTeamMembers(){
 const target=$("teamTable");if(!target)return;target.textContent="Loading team access…";
 const{data,error}=await db.rpc("admin_list_novex_team_members");
 if(error){target.textContent="Could not load team members: "+error.message;return}
 const rows=Array.isArray(data)?data:[];
 $("teamCount").textContent=rows.length+" member"+(rows.length===1?"":"s");
 if(!rows.length){target.innerHTML="<p class='muted'>No team memberships have been created yet.</p>";return}
 const roleOptions=["admin","content_manager","reviewer","support_agent"];
 target.innerHTML="<div class='team-table-wrap'><table><thead><tr><th>ACCOUNT</th><th>ROLE</th><th>STATUS</th><th>ADDED</th><th>ACTION</th></tr></thead><tbody>"+rows.map((m,i)=>{
  const role=String(m.role||"");const opts=roleOptions.map(r=>"<option value='"+r+"' "+(r===role?"selected":"")+">"+r.replaceAll("_"," ")+"</option>").join("");
  const date=m.created_at?new Intl.DateTimeFormat("en-ZM",{dateStyle:"medium"}).format(new Date(m.created_at)):"—";
  return "<tr><td><b>"+esc(m.display_name||m.email||m.user_id)+"</b><div class='muted'>"+esc(m.email||"")+"</div></td><td>"+(role==="super_admin"?"<span class='pill'>Super Admin · protected</span>":"<select class='team-role-select' data-user='"+esc(m.user_id)+"'>"+opts+"</select>")+"</td><td><span class='pill "+(m.is_active?"verified":"draft")+"'>"+(m.is_active?"Active":"Inactive")+"</span></td><td>"+esc(date)+"</td><td>"+(role==="super_admin"?"—":"<button class='outline team-save-row' data-user='"+esc(m.user_id)+"' data-email='"+esc(m.email||"")+"' data-active='"+String(!!m.is_active)+"'>Save</button>")+"</td></tr>";
 }).join("")+"</tbody></table></div>";
 target.querySelectorAll(".team-save-row").forEach(button=>button.addEventListener("click",async()=>{
  const select=target.querySelector(".team-role-select[data-user='"+CSS.escape(button.dataset.user)+"']");
  if(!select)return;
  const nextRole=select.value,nextActive=button.dataset.active==="true";
  if(!confirm("Update "+button.dataset.email+" to "+nextRole.replaceAll("_"," ")+" ("+(nextActive?"active":"inactive")+")?"))return;
  button.disabled=true;button.textContent="Saving…";
  const result=await db.rpc("admin_manage_novex_team_member_by_email",{p_email:button.dataset.email,p_role:nextRole,p_active:nextActive});
  if(result.error){toast("Team update failed: "+result.error.message);button.disabled=false;button.textContent="Save";return}
  toast("Team access updated.");await loadTeamMembers();
 }));
}
$("teamGrantForm").onsubmit=async e=>{
 e.preventDefault();const email=$("teamEmail").value.trim(),role=$("teamRole").value,active=$("teamActive").value==="true",button=$("teamSave");
 if(!email)return;
 if(!confirm("Grant "+role.replaceAll("_"," ")+" access to "+email+"? This changes Novex Studio permissions."))return;
 button.disabled=true;button.textContent="Saving…";$("teamStatus").textContent="Checking account and administrator permissions…";
 try{
  const{data,error}=await db.rpc("admin_manage_novex_team_member_by_email",{p_email:email,p_role:role,p_active:active});
  if(error)throw error;
  $("teamStatus").textContent=(data?.email||email)+" now has "+role.replaceAll("_"," ")+(active?" access.":" access disabled.");
  toast("Team access saved.");await loadTeamMembers();
 }catch(error){$("teamStatus").textContent=error.message||"Could not update team access.";toast($("teamStatus").textContent)}
 finally{button.disabled=false;button.textContent="Save team access"}
};
$("refreshTeam").onclick=loadTeamMembers;
$("refreshDownloads").onclick=loadDownloads;document.querySelectorAll("[data-page]").forEach(b=>b.onclick=()=>page(b.dataset.page));$("menu").onclick=()=>$("sidebar").classList.toggle("open");$("viewer").onclick=()=>location.href="../index.html";$("signout").onclick=async()=>{await db.auth.signOut();location.href="../auth/"};function showStartupError(message,allowRetry=true){
 const panel=$("error");panel.hidden=false;panel.textContent="";
 const detail=document.createElement("p");detail.textContent=message;panel.append(detail);
 if(allowRetry){const retry=document.createElement("button");retry.type="button";retry.className="outline";retry.textContent="Retry connection";retry.onclick=()=>{retry.disabled=true;retry.textContent="Retrying…";start().finally(()=>{retry.disabled=false;retry.textContent="Retry connection"})};panel.append(retry)}
}
let startInProgress=false;
async function start(){
 if(startInProgress)return;startInProgress=true;
 const panel=$("error");panel.hidden=true;panel.textContent="";
 try{
  const sessionResult=await withTimeout(db.auth.getSession(),"Admin sign-in check",12000);
  if(sessionResult.error)throw new Error("Sign-in check failed: "+sessionResult.error.message);
  if(!sessionResult.data.session){location.replace("../auth/?next=admin");return}
  user=sessionResult.data.session.user;
  $("userEmail").textContent=user.email||"Novex admin";
  restoreUploadRecovery();
  // Team-admin accounts may legitimately exist without a profiles row.
  // Resolve both sources independently so a missing profile cannot block a valid active admin membership.
  const [profile,membership]=await Promise.all([
   withTimeout(db.from("profiles").select("role").eq("id",user.id).maybeSingle(),"Administrator profile check",12000),
   withTimeout(db.from("novex_team_members").select("role").eq("user_id",user.id).eq("is_active",true).maybeSingle(),"Team access check",12000)
  ]);
  if(profile.error&&membership.error)throw new Error("Could not verify administrator access. Profile: "+profile.error.message+"; team access: "+membership.error.message);
  const profileRole=profile.data?.role||null;
  const teamRole=membership.data?.role||null;
  if(profileRole==="admin"){accountRole="admin";canDeleteMovies=true}
  else if(["content_manager","admin","super_admin"].includes(teamRole)){
   accountRole=teamRole;canDeleteMovies=["admin","super_admin"].includes(accountRole);
  }else{
   showStartupError("Access denied. This account is not an administrator or active Novex team member.",false);
   return;
  }
  installAdminToolbar(accountRole);
  $("deleteAllDrafts").hidden=!canDeleteMovies;
  if(accountRole!=="admin"&&accountRole!=="super_admin")$("teamNav").hidden=true;
  if(audienceRefreshTimer)clearInterval(audienceRefreshTimer);
  audienceRefreshTimer=setInterval(()=>loadAudienceMetrics().catch(error=>console.warn("Audience metrics refresh failed",error)),30000);
  await withTimeout(load(),"Initial dashboard data",40000);
  const stamp=$("lastRefreshed");
  if(stamp)stamp.textContent="Updated "+new Intl.DateTimeFormat("en-ZM",{timeZone:"Africa/Lusaka",hour:"2-digit",minute:"2-digit"}).format(new Date());
  db.auth.onAuthStateChange((_event,nextSession)=>{if(!nextSession)location.replace("../auth/?next=admin")});
 }catch(error){
  console.error("Novex admin startup failed:",error);
  showStartupError("Novex Studio could not finish loading. "+(error?.message||"Unknown startup error")+" You can retry without refreshing the whole page.");
 }finally{startInProgress=false}
}
start();