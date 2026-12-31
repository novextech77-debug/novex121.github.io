import{createClient}from"https://esm.sh/@supabase/supabase-js@2.89.0";import{SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY}from"./auth/config.js";const API="https://novex-stream-api.novextech77.workers.dev";const MEDIA_API="https://novex-stream-media-api.novextech77.workers.dev";const supabase=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});const $=id=>document.getElementById(id);let session=null,catalog=[],view="home",filter="all",watchlist=[],favorites=[],progress=[],progressRecords=[],ratingSummaries={},myRatings={},heroMetrics={},heroItems=[],heroIndex=0,heroTimer=null,continueExpiryTimer=null;const heroTrailerCache=new Map();let heroTrailerRequestId=0;const DOWNLOAD_API=MEDIA_API+"/v1/downloads/prepare";let downloadBusy=new Set();function localDownloadHistory(){try{return JSON.parse(localStorage.getItem("novex_v2_downloads_"+session.user.id)||"[]")}catch{return[]}}
function saveDownloadHistory(rows){localStorage.setItem("novex_v2_downloads_"+session.user.id,JSON.stringify(rows.slice(0,100)))}
async function renderDownloadHistory(){
 const grid=$("grid"),empty=$("empty"),status=$("status");
 grid.innerHTML="";$("heading").textContent="My Downloads";
 status.textContent="Loading your download activity…";
 let rows=[],remote=true;
 try{
  const response=await fetch(MEDIA_API+"/v1/downloads/history",{headers:{Authorization:"Bearer "+session.access_token}});
  const payload=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(payload.error||"Could not load download history.");
  rows=Array.isArray(payload.items)?payload.items:[];
 }catch(error){remote=false;rows=localDownloadHistory();status.textContent="Your synced download history is temporarily unavailable. Showing this browser's saved activity.";console.warn("Novex download history unavailable",error)}
 if(remote)status.textContent=rows.length?rows.length+" download link"+(rows.length===1?"":"s")+" issued to your account.":"No downloads have been requested on this account yet.";
 empty.hidden=rows.length>0;
 $("emptyTitle").textContent="Your downloads will live here.";
 $("emptyText").textContent="Start a download from a movie or an episode. Novex keeps this activity with your account across devices. The video itself is saved by your browser to your device Downloads folder; Novex cannot scan that folder or verify that the file finished saving.";
 $("browseFromDownloads").hidden=rows.length>0;
 for(const row of rows){
  const c=document.createElement("article");c.className="card download-card";
  const p=document.createElement("div");p.className="poster";p.textContent="↓";
  const t=document.createElement("div");t.className="title";t.textContent=row.title_snapshot||row.title||"Novex download";
  const m=document.createElement("div");m.className="meta";
  const issued=row.issued_at||row.requested_at;
  const expiry=row.expires_at?Date.parse(row.expires_at):0;
  m.textContent=(row.status==="link_issued"?"Secure link issued":"Request recorded")+" · "+(issued?new Date(issued).toLocaleString():"Date unavailable")+(expiry&&expiry<Date.now()?" · Link expired":"");
  const retry=document.createElement("button");retry.className="watch-now";retry.textContent="Prepare download again";
  const item=catalog.find(x=>x.id===(row.title_id));
  retry.disabled=!item;
  retry.title=item?"Prepare a fresh secure link":"This title is no longer in the catalogue.";
  retry.onclick=()=>requestMovieDownload(item,retry,row.episode_id||null);
  c.append(p,t,m,retry);grid.append(c);
 }
}
async function requestMovieDownload(item,button,episodeId=null){const downloadKey=item.id+":"+(episodeId||"movie");if(downloadBusy.has(downloadKey))return;downloadBusy.add(downloadKey);const original=button.textContent;button.disabled=true;button.textContent="Preparing…";try{let result=null;for(let attempt=0;attempt<7;attempt++){const response=await fetch(DOWNLOAD_API,{method:"POST",headers:{Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({title_id:item.id,episode_id:episodeId})});result=await response.json().catch(()=>({}));if(response.status===202){button.textContent="Preparing MP4 "+Math.round(result.percent_complete||0)+"%";await new Promise(resolve=>setTimeout(resolve,8000));continue}if(!response.ok)throw Error(result.error||"Download could not be prepared.");break}if(!result||result.status!=="ready"||!result.download_url)throw Error("The MP4 is still processing. Press Download again in a little while.");const a=document.createElement("a");a.href=result.download_url;a.download=result.file_name||"novex-movie.mp4";a.rel="noopener";a.target="_blank";document.body.append(a);a.click();a.remove();const rows=localDownloadHistory();rows.unshift({id:result.download_id||crypto.randomUUID(),title:result.title||item.title,title_snapshot:result.title||item.title,title_id:item.id,episode_id:episodeId,requested_at:new Date().toISOString(),file_name:result.file_name});saveDownloadHistory(rows);toast("Download link issued. Check your device Downloads folder; Novex cannot confirm when the file finishes saving.");if(view==="downloads")renderDownloadHistory()}catch(error){toast(error.message)}finally{downloadBusy.delete(downloadKey);button.disabled=false;button.textContent=original}}$("year").textContent=new Date().getFullYear();function toast(s){$("toast").textContent=s;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),2500)}async function withTimeout(promise,timeoutMs,message){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(message)),timeoutMs)})])}finally{clearTimeout(timer)}}async function api(path,timeoutMs=10000){const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),timeoutMs);try{const r=await fetch(API+path,{headers:{Authorization:"Bearer "+session.access_token},signal:controller.signal});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||"API request failed ("+r.status+")");return d}catch(error){if(error?.name==="AbortError")throw Error("Novex connection timed out while loading "+path+". Please try again.");throw error}finally{clearTimeout(timer)}}function closeSearchSuggestions(){const panel=$("searchSuggestions");if(panel)panel.hidden=true;const input=$("search");if(input)input.setAttribute("aria-expanded","false")}
function renderSearchSuggestions(){
 const input=$("search"),panel=$("searchSuggestions"),clear=$("clearSearch");if(!input||!panel)return;
 const query=input.value.trim().toLowerCase();if(clear)clear.hidden=!query;if(!query){closeSearchSuggestions();return}
 const matches=catalog.filter(item=>[item.title,item.description,item.genre,item.content_type].filter(Boolean).join(" ").toLowerCase().includes(query)).slice(0,7);
 panel.replaceChildren();panel.hidden=false;input.setAttribute("aria-expanded","true");
 if(!matches.length){const empty=document.createElement("div");empty.className="search-suggestion-empty";const strong=document.createElement("b");strong.textContent="No matches yet";const detail=document.createElement("span");detail.textContent="Try another title, genre or category.";empty.append(strong,detail);panel.append(empty);return}
 for(const item of matches){
  const button=document.createElement("button");button.type="button";button.className="search-suggestion";button.setAttribute("role","option");
  const poster=document.createElement("span");poster.className="search-suggestion-poster";const posterPath=String(item.tmdb_poster_path||"");const posterUrl=item.poster_object_key?MEDIA_API+"/v1/artwork/"+item.id+"/poster?v="+encodeURIComponent(item.poster_object_key):posterPath.startsWith("/")&&/^\/[A-Za-z0-9_./-]+$/.test(posterPath)?"https://image.tmdb.org/t/p/w185"+posterPath:"";if(posterUrl)poster.style.backgroundImage='url("'+posterUrl+'")';else poster.textContent=(item.title||"N").slice(0,1).toUpperCase();
  const copy=document.createElement("span");copy.className="search-suggestion-copy";const title=document.createElement("strong");title.textContent=item.title||"Untitled";const meta=document.createElement("small");meta.textContent=[item.release_year,item.content_type==="short_film"?"Movie":item.content_type||"Movie"].filter(Boolean).join(" · ");copy.append(title,meta);
  const type=document.createElement("span");type.className="search-suggestion-type";type.textContent=(item.content_type==="short_film"?"MOVIE":item.content_type||"MOVIE").toUpperCase();
  button.append(poster,copy,type);button.addEventListener("click",()=>{closeSearchSuggestions();openPlayer(item)});panel.append(button);
 }
 const hint=document.createElement("div");hint.className="search-suggestion-hint";hint.textContent="SELECT A TITLE TO START WATCHING";panel.append(hint);
}async function renderHeroTrailer(item){
 const panel=$("heroTrailerPanel"),frame=$("heroTrailerFrame");if(!panel||!frame)return;
 const requestId=++heroTrailerRequestId;panel.hidden=true;frame.removeAttribute("src");panel.setAttribute("aria-hidden","true");
 if(!item?.id)return;
 let trailer=heroTrailerCache.get(item.id);
 if(trailer===undefined){
  try{
   const response=await fetch(API+"/v1/titles/"+encodeURIComponent(item.id)+"/trailer",{headers:{Authorization:"Bearer "+(session?.access_token||"")}});
   if(!response.ok)throw new Error("Trailer unavailable");
   const payload=await response.json();trailer=typeof payload.youtube_key==="string"&&/^[A-Za-z0-9_-]{11}$/.test(payload.youtube_key)?payload.youtube_key:null;
  }catch{trailer=null}
  heroTrailerCache.set(item.id,trailer);
 }
 if(requestId!==heroTrailerRequestId||heroItems[heroIndex]?.id!==item.id||!trailer)return;
 frame.src="https://www.youtube-nocookie.com/embed/"+trailer+"?autoplay=1&mute=1&controls=0&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3";
 panel.hidden=false;panel.setAttribute("aria-hidden","false");
}
function renderHero(){const section=$("featuredHero");if(!section)return;const maxViews=Math.max(1,...catalog.map(t=>Number(heroMetrics[t.id]?.play_starts||0)));const ranked=catalog.map(item=>{const metric=heroMetrics[item.id]||{},views=Number(metric.play_starts||0),rating=Number(metric.average_rating||0),ratingCount=Number(metric.rating_count||0);const score=views||ratingCount?(views/maxViews*.55+(ratingCount?rating/5:0)*.45):0;return {...item,_heroScore:score,_heroViews:views,_heroRating:rating,_heroRatingCount:ratingCount}}).sort((a,b)=>b._heroScore-a._heroScore||Number(b.is_featured)-Number(a.is_featured)||String(b.published_at||"").localeCompare(String(a.published_at||"")));const diversified=[];for(const type of ["movie","series","anime"]){const match=ranked.find(item=>novexKind(item)===type);if(match)diversified.push(match)}for(const entry of ranked){if(diversified.length>=8)break;if(!diversified.some(item=>item.id===entry.id))diversified.push(entry)}heroItems.splice(0,heroItems.length,...diversified);if(heroIndex>=heroItems.length)heroIndex=0;const item=heroItems[heroIndex];section.hidden=view!=="home"||filter!=="all"||Boolean($("search")?.value.trim())||!item;if(section.hidden){renderHeroTrailer(null);return}if(!item)return;const back=String(item.tmdb_backdrop_path||"");const poster=String(item.tmdb_poster_path||"");const backdrop=item.backdrop_object_key?MEDIA_API+"/v1/artwork/"+item.id+"/backdrop?v="+encodeURIComponent(item.backdrop_object_key):back.startsWith("/")&&/^\/[A-Za-z0-9_./-]+$/.test(back)?"https://image.tmdb.org/t/p/w1280"+back:item.poster_object_key?MEDIA_API+"/v1/artwork/"+item.id+"/poster?v="+encodeURIComponent(item.poster_object_key):poster.startsWith("/")&&/^\/[A-Za-z0-9_./-]+$/.test(poster)?"https://image.tmdb.org/t/p/w780"+poster:null;const heroBackdrop=$("heroBackdrop");heroBackdrop.classList.add("is-fading");window.setTimeout(()=>{heroBackdrop.style.backgroundImage=backdrop?'url("'+backdrop+'")':"radial-gradient(ellipse at 75% 40%,#69212d 0%,#281219 42%,#101014 78%)";heroBackdrop.classList.remove("is-fading")},180);$("heroLabel").textContent="● "+(item._heroViews?"MOST WATCHED":"FEATURED")+" · "+(item._heroRatingCount?"HIGHLY RATED":"NOVEX PICKS");$("heroTitle").textContent=item.title||"Novex featured title";$("heroDescription").textContent=item.description||"Discover "+(item.content_type||"this story")+" on Novex Stream.";const meta=[];if(item.release_year)meta.push(item.release_year);if(item.content_type)meta.push((item.content_type==="short_film"?"MOVIE":item.content_type.toUpperCase()));if(item.genre)meta.push(Array.isArray(item.genre)?item.genre.join(" · "):item.genre);if(item._heroRatingCount)meta.push("★ "+item._heroRating.toFixed(1)+"/5");if(item._heroViews)meta.push(item._heroViews.toLocaleString()+" views");$("heroMeta").innerHTML=meta.map(x=>"<span>"+x+"</span>").join("");$("heroCounter").textContent=String(heroIndex+1).padStart(2,"0")+" / "+String(heroItems.length).padStart(2,"0");const indicators=$("heroIndicators");indicators.replaceChildren();heroItems.forEach((entry,index)=>{const b=document.createElement("button");b.type="button";b.className=index===heroIndex?"active":"";b.setAttribute("aria-label","Show featured title "+(index+1)+": "+entry.title);b.addEventListener("click",()=>{heroIndex=index;renderHero()});indicators.append(b)});$("heroWatch").onclick=()=>openPlayer(item);const save=$("heroWatchlist");if(save){save.textContent=watchlist.includes(item.id)?"✓ In watchlist":"＋ Watchlist";save.onclick=()=>toggleSavedTitle("watchlists",watchlist,item.id,save)}const info=$("heroMoreInfo");if(info)info.onclick=()=>showTitleInfo(item);renderHeroTrailer(item)}

function novexKind(item){return item.content_type==="short_film"?"movie":(item.content_type||"movie")}
function novexPoster(item){const path=String(item.tmdb_poster_path||"");return item.poster_object_key?MEDIA_API+"/v1/artwork/"+item.id+"/poster?v="+encodeURIComponent(item.poster_object_key):path.startsWith("/")?"https://image.tmdb.org/t/p/w500"+path:""}
function novexCard(item,rank){const card=document.createElement("article");card.className="card novex-curated-card";const poster=document.createElement("div");poster.className="poster";const image=novexPoster(item);if(image){poster.style.backgroundImage='url("'+image+'")';poster.setAttribute("role","img");poster.setAttribute("aria-label",(item.title||"Title")+" poster")}else poster.textContent=(item.title||"N").slice(0,1).toUpperCase();if(rank){const number=document.createElement("span");number.className="rank-number";number.textContent=String(rank);poster.append(number)}const preview=document.createElement("div");preview.className="card-preview";const name=document.createElement("strong");name.textContent=item.title||"Untitled";const metric=heroMetrics[item.id]||{};const rating=Number(metric.average_rating||ratingSummaries[item.id]?.average_rating||0);const detail=document.createElement("span");detail.textContent=[item.release_year,rating?"★ "+rating.toFixed(1):null,novexKind(item)==="movie"?(item.runtime_minutes?item.runtime_minutes+" min":"Feature film"):(item.episode_count?item.episode_count+" episodes":novexKind(item))].filter(Boolean).join(" · ");const synopsis=document.createElement("p");synopsis.textContent=item.description||"Discover this title on Novex Stream.";const actions=document.createElement("div");actions.className="card-preview-actions";const watch=document.createElement("button");watch.type="button";watch.textContent="▶ Watch now";watch.onclick=()=>openPlayer(item);const save=document.createElement("button");save.type="button";save.textContent=watchlist.includes(item.id)?"✓ Saved":"+ Watchlist";save.onclick=()=>toggleSavedTitle("watchlists",watchlist,item.id,save);const info=document.createElement("button");info.type="button";info.textContent="More info";info.onclick=()=>showTitleInfo(item);actions.append(watch,save,info);preview.append(name,detail,synopsis,actions);const title=document.createElement("div");title.className="title";title.textContent=item.title||"Untitled";const meta=document.createElement("div");meta.className="meta";meta.textContent=[item.release_year,novexKind(item).toUpperCase()].filter(Boolean).join(" · ");card.append(poster,preview,title,meta);card.addEventListener("click",event=>{if(!event.target.closest("button"))card.classList.toggle("is-expanded")});return card}
const CONTINUE_WATCHING_TTL_MS=96*60*60*1000;
async function expireContinueWatching(records){
 const cutoffMs=Date.now()-CONTINUE_WATCHING_TTL_MS,cutoffIso=new Date(cutoffMs).toISOString();
 const timestamp=row=>Date.parse(row.updated_at||row.last_watched_at||row.last_watched||row.watched_at||"");
 const expired=(records||[]).filter(row=>{const value=timestamp(row);return Number.isFinite(value)&&value<=cutoffMs});
 if(expired.length){
  const{error}=await supabase.from("watch_progress").delete().eq("user_id",session.user.id).lt("updated_at",cutoffIso);
  if(error)throw error;
 }
 progressRecords=(records||[]).filter(row=>{const value=timestamp(row);return Number.isFinite(value)&&value>cutoffMs});
 progress=[...new Set(progressRecords.filter(row=>!row.completed&&Number(row.position_seconds)>0).map(row=>row.title_id).filter(Boolean))];
 return expired.length;
}
function renderCuratedHome(){const root=$("grid");root.replaceChildren();const score=item=>{const m=heroMetrics[item.id]||{};return Number(m.play_starts||0)+Number(m.average_rating||0)*Number(m.rating_count||0)*4+(item.is_featured?12:0)};const all=catalog.slice(),trending=all.slice().sort((a,b)=>score(b)-score(a)),recentCutoff=Date.now()-48*60*60*1000,recent=all.filter(item=>{const addedAt=Date.parse(item.published_at||"");return Number.isFinite(addedAt)&&addedAt>=recentCutoff&&addedAt<=Date.now()}).sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at));const rows=[];if(progress.length)rows.push(["Continue Watching",all.filter(x=>progress.includes(x.id))]);rows.push(["Trending Now",trending.slice(0,14)],["Top 10 on Novex Stream",trending.slice(0,10)],["Recently Added",recent.slice(0,14)],["Popular Movies",trending.filter(x=>novexKind(x)==="movie").slice(0,14)],["Binge-Worthy Series",trending.filter(x=>novexKind(x)==="series").slice(0,14)],["Featured Anime",trending.filter(x=>novexKind(x)==="anime").slice(0,14)]);const genres=new Map();for(const item of all){const values=Array.isArray(item.genre)?item.genre:String(item.genre||"").split(/[,/|]/);for(const raw of values){const genre=String(raw||"").trim();if(genre){if(!genres.has(genre))genres.set(genre,[]);genres.get(genre).push(item)}}}for(const [genre,items] of [...genres.entries()].sort((a,b)=>a[0].localeCompare(b[0])).slice(0,4))rows.push([genre,items.slice(0,12)]);const offset=(new Date().getUTCDate()+new Date().getUTCMonth())%Math.max(1,rows.length-1);if(rows.length>2)rows.push(...rows.splice(1,offset));for(const [label,items] of rows){if(!items.length)continue;const shelf=document.createElement("section");shelf.className="title-shelf curated-shelf";const heading=document.createElement("div");heading.className="shelf-heading";const h=document.createElement("h3");h.textContent=label;const controls=document.createElement("div");controls.className="shelf-controls";const left=document.createElement("button"),right=document.createElement("button");left.type=right.type="button";left.textContent="‹";right.textContent="›";const track=document.createElement("div");track.className="shelf-track";left.onclick=()=>track.scrollBy({left:-track.clientWidth*.8,behavior:"smooth"});right.onclick=()=>track.scrollBy({left:track.clientWidth*.8,behavior:"smooth"});controls.append(left,right);heading.append(h,controls);shelf.append(heading,track);items.forEach((item,index)=>track.append(novexCard(item,label==="Top 10 on Novex Stream"?index+1:null)));root.append(shelf)}}
function showTitleInfo(item){let dialog=$("titleInfoDialog");if(!dialog){dialog=document.createElement("dialog");dialog.id="titleInfoDialog";dialog.className="title-info-dialog";dialog.innerHTML='<button class="title-info-close" type="button">×</button><span class="title-info-kicker">NOVEX STREAM · TITLE DETAILS</span><h2></h2><p></p><div class="title-info-meta"></div><div class="title-info-actions"><button class="title-info-watch" type="button">▶ Watch now</button><button class="title-info-save" type="button">＋ Watchlist</button></div>';document.body.append(dialog);dialog.querySelector(".title-info-close").onclick=()=>dialog.close()}dialog.querySelector("h2").textContent=item.title||"Untitled";dialog.querySelector("p").textContent=item.description||"Discover this title on Novex Stream.";dialog.querySelector(".title-info-meta").textContent=[item.release_year,novexKind(item).toUpperCase(),item.genre].filter(Boolean).join(" · ");dialog.querySelector(".title-info-watch").onclick=()=>{dialog.close();openPlayer(item)};const save=dialog.querySelector(".title-info-save");save.textContent=watchlist.includes(item.id)?"✓ In watchlist":"+ Watchlist";save.onclick=()=>toggleSavedTitle("watchlists",watchlist,item.id,save);dialog.showModal()}
function render(){renderHero();if(view==="home"&&filter==="all"&&!$("search").value.trim()){renderCuratedHome();$("empty").hidden=catalog.length>0;$("heading").textContent="Discover something extraordinary";return}let list=catalog.filter(x=>filter==="all"||((x.content_type==="short_film"?"movie":x.content_type)||"movie")===filter);const q=$("search").value.trim().toLowerCase();if(q)list=list.filter(x=>[x.title,x.description,x.genre,x.content_type].filter(Boolean).join(" ").toLowerCase().includes(q));if(view==="watchlist")list=list.filter(x=>watchlist.includes(x.id));if(view==="favorites")list=list.filter(x=>favorites.includes(x.id));if(view==="continue")list=list.filter(x=>progress.includes(x.id));if(view==="downloads"){renderDownloadHistory();return}$("browseFromDownloads").hidden=true;$("grid").innerHTML="";$("heading").textContent=view==="watchlist"?"My watchlist":view==="favorites"?"Your favourites":view==="continue"?"Continue watching":filter==="all"?"Explore the catalogue":filter[0].toUpperCase()+filter.slice(1);$("empty").hidden=list.length>0;$("emptyTitle").textContent=view==="watchlist"?"Your watchlist is waiting.":view==="favorites"?"Save the stories you love.":view==="continue"?"Nothing to continue just yet.":"Your next favourite is on its way.";$("emptyText").textContent=view==="watchlist"?"Add titles to your watchlist and they will appear here.":view==="favorites"?"Mark titles as favourites and find them here.":view==="continue"?"Your viewing progress will appear here after you start watching.":"There are no published titles in this section yet. Check back as the Novex team adds licensed content.";let shelfTarget=$("grid"),shelfKind=null;const shelfOrder=["movie","series","anime"];if(view==="home"&&filter==="all"&&!q){list.sort((a,b)=>shelfOrder.indexOf(a.content_type==="short_film"?"movie":(a.content_type||"movie"))-shelfOrder.indexOf(b.content_type==="short_film"?"movie":(b.content_type||"movie")))}for(const item of list){const kind=item.content_type==="short_film"?"movie":(item.content_type||"movie");if(view==="home"&&filter==="all"&&!q&&kind!==shelfKind){shelfKind=kind;const shelf=document.createElement("section");shelf.className="title-shelf";const shelfHeading=document.createElement("h3");shelfHeading.textContent=kind==="movie"?"Popular Movies":kind==="series"?"Binge-worthy Series":kind==="anime"?"Anime to Explore":kind;const track=document.createElement("div");track.className="shelf-track";shelf.append(shelfHeading,track);$("grid").append(shelf);shelfTarget=track}const c=document.createElement("article");c.className="card";const p=document.createElement("div");p.className="poster";const posterPath=String(item.tmdb_poster_path||"");const posterUrl=item.poster_object_key?MEDIA_API+"/v1/artwork/"+item.id+"/poster?v="+encodeURIComponent(item.poster_object_key):posterPath.startsWith("/")&&/^\/[A-Za-z0-9_./-]+$/.test(posterPath)?"https://image.tmdb.org/t/p/w500"+posterPath:"";if(posterUrl){p.style.backgroundImage=`url("${posterUrl}")`;p.style.backgroundSize="cover";p.style.backgroundPosition="center";p.setAttribute("role","img");p.setAttribute("aria-label",(item.title||"Title")+" poster")}else{p.textContent=(item.title||"N").slice(0,1).toUpperCase();}const t=document.createElement("div");t.className="title";t.textContent=item.title||"Untitled";const m=document.createElement("div");m.className="meta";m.textContent=[item.release_year,kind,item.is_limited_time_free?"Limited-Time Free":item.is_premium?"Premium":"Free"].filter(Boolean).join(" · ");c.append(p,t,m);if(item.is_limited_time_free){const promo=document.createElement("span");promo.className="limited-free-badge";promo.textContent=item.limited_time_free_label||"LIMITED-TIME FREE";c.append(promo)}if(["movie","series","anime"].includes(kind)){const summary=ratingSummaries[item.id]||{};const rating=document.createElement("div");rating.className="rating-summary";rating.textContent="★ "+(Number(summary.average_rating||0).toFixed(1))+" · "+(summary.rating_count||0)+" ratings";const controls=document.createElement("div");controls.className="rating-controls";const current=Number(myRatings[item.id]||0);for(let n=1;n<=5;n++){const b=document.createElement("button");b.type="button";b.className="star"+(n<=current?" selected":"");b.textContent="★";b.setAttribute("aria-label","Rate "+n+" out of 5");b.title="Rate "+n+" out of 5";b.addEventListener("click",()=>saveRating(item.id,n,b));controls.append(b)}c.append(rating,controls)}const savedActions=document.createElement("div");savedActions.className="saved-actions";const watchlistButton=document.createElement("button");watchlistButton.type="button";watchlistButton.className="outline save-toggle";watchlistButton.textContent=watchlist.includes(item.id)?"✓ In watchlist":"+ Watchlist";watchlistButton.addEventListener("click",()=>toggleSavedTitle("watchlists",watchlist,item.id,watchlistButton));const favoriteButton=document.createElement("button");favoriteButton.type="button";favoriteButton.className="outline save-toggle";favoriteButton.textContent=favorites.includes(item.id)?"♥ Favorited":"♡ Favorite";favoriteButton.addEventListener("click",()=>toggleSavedTitle("favorites",favorites,item.id,favoriteButton));savedActions.append(watchlistButton,favoriteButton);c.append(savedActions);const watch=document.createElement("button");watch.type="button";watch.className="watch-now";watch.textContent=kind==="movie"?"▶ Watch movie":"▶ Choose episode";watch.addEventListener("click",()=>openPlayer(item));c.append(watch);if(kind==="movie"){const download=document.createElement("button");download.type="button";download.className="download-now";download.textContent="↓ Download movie";download.addEventListener("click",()=>requestMovieDownload(item,download));c.append(download)}else if(["series","anime"].includes(item.content_type)){const download=document.createElement("button");download.type="button";download.className="download-now";download.textContent="↓ Download episode";download.addEventListener("click",()=>openPlayer(item));c.append(download)}shelfTarget.append(c)}}async function toggleSavedTitle(table,currentIds,titleId,button){const exists=currentIds.includes(titleId);button.disabled=true;try{const query=exists?supabase.from(table).delete().eq("user_id",session.user.id).eq("title_id",titleId):supabase.from(table).insert({user_id:session.user.id,title_id:titleId});const{error}=await query;if(error)throw error;if(table==="watchlists")watchlist=exists?watchlist.filter(x=>x!==titleId):[...watchlist,titleId];else favorites=exists?favorites.filter(x=>x!==titleId):[...favorites,titleId];button.textContent=table==="watchlists"?(exists?"+ Watchlist":"✓ In watchlist"):(exists?"♡ Favorite":"♥ Favorited");if((view==="watchlist"&&table==="watchlists")||(view==="favorites"&&table==="favorites"))render();toast(exists?"Removed from "+(table==="watchlists"?"watchlist.":"favourites."):"Saved to "+(table==="watchlists"?"watchlist.":"favourites."))}catch(error){toast("Could not update your list: "+error.message)}finally{button.disabled=false}}
async function saveRating(titleId,rating,button){button.disabled=true;try{const{error}=await supabase.from("title_ratings").upsert({title_id:titleId,user_id:session.user.id,rating},{onConflict:"title_id,user_id"});if(error)throw error;myRatings[titleId]=rating;const{data,error:readError}=await supabase.from("title_rating_summary").select("title_id,average_rating,rating_count").eq("title_id",titleId).maybeSingle();if(readError)throw readError;if(data)ratingSummaries[titleId]=data;render();toast("Your rating has been saved.");}catch(e){toast("Rating could not be saved: "+e.message);}finally{button.disabled=false}}async function loadRatings(){const ids=catalog.map(x=>x.id);if(!ids.length)return;const [a,b]=await Promise.all([supabase.from("title_rating_summary").select("title_id,average_rating,rating_count").in("title_id",ids),supabase.from("title_ratings").select("title_id,rating").eq("user_id",session.user.id).in("title_id",ids)]);if(!a.error)(a.data||[]).forEach(x=>ratingSummaries[x.title_id]=x);if(!b.error)(b.data||[]).forEach(x=>myRatings[x.title_id]=x)}let activeHls=null,activeTitle=null,activeEpisodeId=null,heartbeatTimer=null,activeAnalyticsSession=null,analyticsSequence=0,analyticsAccessToken=null,lastProgressSave=0,progressSaveBusy=false,activeCaptionMetadata=[];
function detectPlayerDevice(){
 const ua=navigator.userAgent||"";
 if(/SmartTV|Smart-TV|SMART-TV|Android TV|GoogleTV|Google TV|HbbTV|Tizen|Web0S|webOS|NetCast|AppleTV|AFT[A-Z0-9]|BRAVIA|Viera|Roku|Hisense|VIDAA|Philips.*TV/i.test(ua))return "tv";
 const mobileUA=/Android|iPhone|iPod|Mobile|Windows Phone|IEMobile/i.test(ua);
 const compact=window.matchMedia?.("(max-width: 760px)").matches||false;
 const touch=window.matchMedia?.("(pointer: coarse)").matches||navigator.maxTouchPoints>1;
 if(mobileUA||(compact&&touch))return "phone";
 return "computer";
}
function applyPlayerDeviceProfile(){
 const dialog=$("watchDialog");if(!dialog)return;
 const profile=detectPlayerDevice();
 dialog.dataset.device=profile;dialog.dataset.deviceMode="auto";
}
function populateQualityLevels(){
 const select=$("playerQualitySelect");if(!select)return;
 select.replaceChildren();const auto=document.createElement("option");auto.value="-1";auto.textContent="Auto";select.append(auto);
 if(!activeHls||!activeHls.levels?.length){select.disabled=true;return}
 const levels=activeHls.levels.map((level,index)=>({level,index})).sort((a,b)=>(b.level.height||0)-(a.level.height||0));
 for(const item of levels){const option=document.createElement("option");option.value=String(item.index);option.textContent=item.level.height?item.level.height+"p":Math.round((item.level.bitrate||0)/1000)+" kbps";select.append(option)}
 select.disabled=false;select.value="-1";
}

function playerTimeLabel(value){if(!Number.isFinite(value)||value<0)return "00:00";const seconds=Math.floor(value);const hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60),rest=seconds%60;return hours?String(hours).padStart(2,"0")+":"+String(minutes).padStart(2,"0")+":"+String(rest).padStart(2,"0"):String(minutes).padStart(2,"0")+":"+String(rest).padStart(2,"0")}
function refreshPlayerControls(){
 const video=$("watchVideo"),seek=$("playerSeek"),time=$("playerTime"),play=$("playerTogglePlay"),mute=$("playerMute"),volume=$("playerVolume"),pip=$("playerPip"),loading=$("playerLoading");
 if(!video||!seek)return;
 const duration=Number.isFinite(video.duration)?video.duration:0,position=Number(video.currentTime)||0,played=duration?position/duration*100:0;
 let buffered=played;if(video.buffered?.length&&duration){try{buffered=Math.max(played,video.buffered.end(video.buffered.length-1)/duration*100)}catch{}}
 seek.value=String(duration?Math.round(played*10):0);seek.style.setProperty("--played",played+"%");seek.style.setProperty("--buffered",buffered+"%");
 seek.title=playerTimeLabel(position)+" / "+playerTimeLabel(duration);
 if(time)time.textContent=playerTimeLabel(position)+" / "+playerTimeLabel(duration);
 if(play){play.textContent=video.paused?"▶":"Ⅱ";play.setAttribute("aria-label",video.paused?"Play":"Pause")}
 if(mute){mute.textContent=video.muted||video.volume===0?"◖×":"◖))";mute.setAttribute("aria-label",video.muted?"Unmute":"Mute")}
 if(volume&&document.activeElement!==volume)volume.value=String(video.muted?0:video.volume);
 if(pip)pip.hidden=!(document.pictureInPictureEnabled&&typeof video.requestPictureInPicture==="function");
 if(loading)loading.hidden=!(video.readyState<3&&!video.paused&&!video.ended);
}
let playerControlsTimer=null;
function revealPlayerControls(){
 const stage=document.querySelector(".video-stage"),controls=$("playerControls");if(!stage||!controls)return;
 controls.classList.remove("is-hidden");if(playerControlsTimer)clearTimeout(playerControlsTimer);
 if(!$("watchVideo").paused){playerControlsTimer=setTimeout(()=>{if(!$("watchVideo").paused&&!controls.matches(":focus-within")&&!stage.matches(":hover"))controls.classList.add("is-hidden")},2400)}
}
function populateAudioTracks(){
 const select=$("playerAudioSelect");if(!select)return;
 const tracks=activeHls?.audioTracks||[],previous=Number(select.value);
 select.replaceChildren();const fallback=document.createElement("option");fallback.value="-1";fallback.textContent="Default audio";select.append(fallback);
 tracks.forEach((track,index)=>{const option=document.createElement("option");option.value=String(index);option.textContent=track.name||track.lang||("Audio "+(index+1));select.append(option)});
 select.disabled=tracks.length<2;select.value=previous>=0&&previous<tracks.length?String(previous):"-1";
}
function setupNovexPlayerControls(){
 const video=$("watchVideo"),stage=document.querySelector(".video-stage");if(!video||!stage||stage.dataset.controlsReady)return;stage.dataset.controlsReady="true";
 $("playerTogglePlay").addEventListener("click",()=>{if(video.paused)video.play().catch(()=>{});else video.pause();revealPlayerControls()});
 $("playerRewind").addEventListener("click",()=>{video.currentTime=Math.max(0,(video.currentTime||0)-10);revealPlayerControls()});
 const stepEpisode=async(direction)=>{const select=$("watchEpisode"),options=[...select.options],index=options.findIndex(option=>option.value===select.value),next=index+direction;if(next<0||next>=options.length)return;select.value=options[next].value;const play=$("playSelectedEpisode");if(play)play.click()};
 $("playerPrevEpisode").addEventListener("click",()=>stepEpisode(-1));
 $("playerNextEpisode").addEventListener("click",()=>stepEpisode(1));
 $("playerForward").addEventListener("click",()=>{video.currentTime=Math.min(video.duration||Infinity,(video.currentTime||0)+10);revealPlayerControls()});
 $("playerSeek").addEventListener("input",event=>{if(Number.isFinite(video.duration)&&video.duration>0)video.currentTime=Number(event.target.value)/1000*video.duration;refreshPlayerControls()});
 $("playerSeek").addEventListener("pointermove",event=>{const rect=event.currentTarget.getBoundingClientRect(),fraction=Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));event.currentTarget.title=playerTimeLabel(fraction*(video.duration||0))});
 $("playerMute").addEventListener("click",()=>{video.muted=!video.muted;refreshPlayerControls()});
 $("playerVolume").addEventListener("input",event=>{video.volume=Number(event.target.value);video.muted=video.volume===0;refreshPlayerControls()});
 $("playerPip").addEventListener("click",async()=>{try{if(document.pictureInPictureElement)await document.exitPictureInPicture();else if(document.pictureInPictureEnabled)await video.requestPictureInPicture()}catch(error){toast("Picture-in-picture is unavailable in this browser.")}});
 $("playerStageFullscreen").addEventListener("click",togglePlayerFullscreen);
 ["play","pause","timeupdate","progress","loadedmetadata","volumechange","durationchange","waiting","playing","canplay","ended","emptied"].forEach(name=>video.addEventListener(name,()=>{refreshPlayerControls();if(name==="play"||name==="pause"||name==="waiting"||name==="playing")revealPlayerControls()}));
 stage.addEventListener("pointermove",revealPlayerControls,{passive:true});stage.addEventListener("pointerdown",revealPlayerControls,{passive:true});stage.addEventListener("focusin",revealPlayerControls);stage.addEventListener("mouseleave",()=>{if(!video.paused&&!$("playerControls").matches(":focus-within"))$("playerControls").classList.add("is-hidden")});
 $("playerAudioSelect").addEventListener("change",event=>{if(activeHls){const index=Number(event.target.value);if(Number.isInteger(index)&&index>=0&&index<activeHls.audioTracks.length)activeHls.audioTrack=index}});
 refreshPlayerControls();
}
async function togglePlayerFullscreen(){
 const dialog=$("watchDialog"),stage=dialog?.querySelector(".video-stage"),video=$("watchVideo");
 if(!dialog||!stage)return;
 const full=document.fullscreenElement||document.webkitFullscreenElement;
 const active=full===stage||stage.classList.contains("is-expanded");
 if(active){
  stage.classList.remove("is-expanded");
  try{
   if(full===stage){
    if(document.exitFullscreen)await document.exitFullscreen();
    else if(document.webkitExitFullscreen)document.webkitExitFullscreen();
   }
  }catch(error){}
  try{screen.orientation?.unlock?.()}catch{}
  return;
 }
 // Apply the viewport layout immediately. Native fullscreen is an enhancement,
 // not a prerequisite for the player to expand.
 stage.classList.add("is-expanded");
 revealPlayerControls();
 try{
  const request=stage.requestFullscreen||stage.webkitRequestFullscreen;
  if(request)await request.call(stage,{navigationUI:"hide"});
  if(dialog.dataset.device==="phone"){try{await screen.orientation?.lock?.("landscape")}catch{}}
 }catch(error){
  // Keep the CSS viewport expansion active when browser fullscreen is denied.
  toast("Expanded player mode enabled. Use Esc to return.");
 }
}
function handlePlayerKeyboard(event){
 const dialog=$("watchDialog");if(!dialog?.open)return;
 const target=event.target,tag=target?.tagName?.toLowerCase();
 if(["input","textarea","select","button"].includes(tag)||target?.isContentEditable)return;
 const video=$("watchVideo"),tv=dialog.dataset.device==="tv";
 if(tv&&["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(event.key)&&target!==video){
  const controls=[...dialog.querySelectorAll('button:not([disabled]),select:not([disabled]),video')].filter(el=>el.getClientRects().length);
  if(controls.length){event.preventDefault();const current=controls.indexOf(document.activeElement);const step=(event.key==="ArrowRight"||event.key==="ArrowDown")?1:-1;controls[(current<0?0:(current+step+controls.length)%controls.length)].focus();return}
 }
 if(event.key===" "||event.key.toLowerCase()==="k"){event.preventDefault();if(video.paused)video.play().catch(()=>{});else video.pause()}
 else if(event.key==="ArrowRight"){event.preventDefault();video.currentTime=Math.min(video.duration||Infinity,video.currentTime+10)}
 else if(event.key==="ArrowLeft"){event.preventDefault();video.currentTime=Math.max(0,video.currentTime-10)}
 else if(event.key.toLowerCase()==="m"){event.preventDefault();video.muted=!video.muted}
 else if(event.key.toLowerCase()==="f"){event.preventDefault();togglePlayerFullscreen()}
 else if(event.key==="Escape"||event.key==="Backspace"){const full=document.fullscreenElement||document.webkitFullscreenElement,stage=dialog.querySelector(".video-stage");if(full&&(full===dialog||dialog.contains(full))||stage?.classList.contains("is-expanded")){stage?.classList.remove("is-expanded");if(full&&(full===dialog||dialog.contains(full))){if(document.exitFullscreen)document.exitFullscreen().catch(()=>{});else if(document.webkitExitFullscreen)document.webkitExitFullscreen();}try{screen.orientation?.unlock?.()}catch{}}else dialog.close()}
}

function resetSubtitleControls(){
 const wrap=$("subtitleControls"),toggle=$("subtitleToggle"),select=$("subtitleTrackSelect"),status=$("subtitleStatus");
 if(wrap)wrap.hidden=true;
 if(toggle){toggle.disabled=true;toggle.textContent="CC Off"}
 if(select){select.replaceChildren();select.hidden=true}
 if(status)status.textContent="Checking Cloudflare caption tracks…";activeCaptionMetadata=[];
}
function populateSubtitleTracks(){
 const wrap=$("subtitleControls"),toggle=$("subtitleToggle"),select=$("subtitleTrackSelect"),status=$("subtitleStatus");
 if(!wrap||!toggle||!select)return;
 const tracks=activeHls?.subtitleTracks||[];
 if(!tracks.length){if(activeCaptionMetadata.length){wrap.hidden=false;toggle.disabled=true;toggle.textContent="CC Off";if(status)status.textContent=activeCaptionMetadata.some(x=>x.status==="inprogress")?"Cloudflare is preparing captions. They will appear here when ready.":"Cloudflare reports "+activeCaptionMetadata.length+" caption track(s), but this stream has not exposed them to the player yet.";}else wrap.hidden=true;return}
 select.replaceChildren();
 const off=document.createElement("option");off.value="-1";off.textContent="Subtitles off";select.append(off);
 tracks.forEach((track,index)=>{const option=document.createElement("option");option.value=String(index);option.textContent=track.name||track.lang||("Subtitle "+(index+1));select.append(option)});
 select.hidden=tracks.length<2;
 const preferred=localStorage.getItem("novex_subtitle_language")||"";
 const preferredIndex=preferred?tracks.findIndex(track=>String(track.lang||"").toLowerCase()===preferred.toLowerCase()||String(track.name||"").toLowerCase()===preferred.toLowerCase()):-1;
 select.value=String(preferredIndex>=0?preferredIndex:-1);
 wrap.hidden=false;toggle.disabled=false;toggle.textContent=preferredIndex>=0?"CC On":"CC Off";if(preferredIndex>=0)activeHls.subtitleTrack=preferredIndex;
 const hlsSubtitleStatus=$("subtitleStatus");if(hlsSubtitleStatus)hlsSubtitleStatus.textContent=tracks.length+" subtitle track"+(tracks.length===1?"":"s")+" available"+(preferredIndex>=0?". Your saved language is enabled.":". Choose your preferred language.");
}
function setSubtitleTrack(value){
 const index=Number(value);
 if(activeHls){activeHls.subtitleTrack=index;const track=index>=0?activeHls.subtitleTracks[index]:null;if(track?.lang)localStorage.setItem("novex_subtitle_language",track.lang);else if(index<0)localStorage.removeItem("novex_subtitle_language");const toggle=$("subtitleToggle");if(toggle)toggle.textContent=index<0?"CC Off":"CC On";return}
 const tracks=$("watchVideo").textTracks;
 for(let i=0;i<tracks.length;i++)tracks[i].mode=i===index?"showing":"disabled";
 const selected=index>=0?tracks[index]:null;if(selected?.language)localStorage.setItem("novex_subtitle_language",selected.language);else if(index<0)localStorage.removeItem("novex_subtitle_language");
 const toggle=$("subtitleToggle");if(toggle)toggle.textContent=index<0?"CC Off":"CC On";
}
function clearVideo(){
 const video=$("watchVideo");
 video.pause();
 if(activeHls){activeHls.destroy();activeHls=null}
 resetSubtitleControls();
 const quality=$("playerQualitySelect");if(quality){quality.replaceChildren();const auto=document.createElement("option");auto.value="-1";auto.textContent="Auto";quality.append(auto);quality.disabled=true}
 video.removeAttribute("src");
 video.load();
}
async function sendAnalyticsHeartbeat(playing=true){if(!activeAnalyticsSession||!analyticsAccessToken)return;analyticsSequence++;try{const hb=await fetch("https://novex-stream-analytics-api.novextech77.workers.dev/v1/playback/sessions/"+activeAnalyticsSession+"/heartbeat",{method:"POST",headers:{Authorization:"Bearer "+analyticsAccessToken,"Content-Type":"application/json"},body:JSON.stringify({sequence_no:analyticsSequence,playing})});if(!hb.ok&&hb.status!==429)console.warn("Novex analytics heartbeat rejected",hb.status)}catch(error){console.warn("Novex analytics heartbeat failed",error)}}
async function saveWatchProgress(force=false,completed=false){const video=$("watchVideo");if(!activeTitle||!session||!video)return;const now=Date.now();if(!force&&now-lastProgressSave<15000)return;if(progressSaveBusy)return;const position=Math.max(0,Math.floor(video.currentTime||0)),duration=Math.max(0,Math.floor(video.duration||0));if(position<1&&!completed)return;progressSaveBusy=true;lastProgressSave=now;try{const row={user_id:session.user.id,title_id:activeTitle.id,episode_id:activeEpisodeId,position_seconds:position,duration_seconds:duration||null,completed:completed||Boolean(duration&&position>=duration-5),updated_at:new Date().toISOString()};const{error}=await supabase.from("watch_progress").upsert(row,{onConflict:"user_id,title_id,episode_id"});if(error)throw error;progressRecords=[...progressRecords.filter(x=>!(x.title_id===row.title_id&&x.episode_id===row.episode_id)),row];if(row.completed){const refreshed=await supabase.from("watch_progress").select("title_id,episode_id,position_seconds,completed,updated_at").eq("user_id",session.user.id);if(!refreshed.error){progressRecords=refreshed.data||[];progress=[...new Set(progressRecords.filter(x=>!x.completed&&x.position_seconds>0).map(x=>x.title_id))]}}else if(!progress.includes(activeTitle.id))progress=[...progress,activeTitle.id]}catch(error){console.warn("Novex watch progress could not be saved",error)}finally{progressSaveBusy=false}}
async function requestPlayback(item,episodeId=null){
 await saveWatchProgress(true);
 if(heartbeatTimer){clearInterval(heartbeatTimer);heartbeatTimer=null}activeAnalyticsSession=null;analyticsAccessToken=null;
 clearVideo();activeEpisodeId=episodeId||null;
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
 activeAnalyticsSession=payload.analytics_session_id||null;analyticsAccessToken=data.session.access_token;analyticsSequence=0;activeCaptionMetadata=Array.isArray(payload.captions)?payload.captions:[];
 const video=$("watchVideo"),manifest=payload.playback?.hls,direct=payload.playback?.mp4;
 if(direct){
  resetSubtitleControls();$("watchStatus").textContent="Secure original MP4 ready. Adaptive quality selection is not available for this file.";
  video.src=direct;
 }else{
 if(!manifest)throw Error("The secure stream did not return a playable video source.");
 $("watchStatus").textContent="Secure stream ready. Loading adaptive video…";
 resetSubtitleControls();
 if(video.canPlayType("application/vnd.apple.mpegurl")){
  video.src=manifest;
  const nativeTracks=video.textTracks;
  const refreshNative=()=>{
   if(!nativeTracks.length){if(activeCaptionMetadata.length){const wrap=$("subtitleControls"),toggle=$("subtitleToggle");wrap.hidden=false;toggle.disabled=true;$("subtitleStatus").textContent="Cloudflare reports "+activeCaptionMetadata.length+" caption track(s); waiting for the browser to expose them.";}return}
   const wrap=$("subtitleControls"),toggle=$("subtitleToggle"),select=$("subtitleTrackSelect");
   select.replaceChildren();const off=document.createElement("option");off.value="-1";off.textContent="Subtitles off";select.append(off);
   for(let i=0;i<nativeTracks.length;i++){const option=document.createElement("option");option.value=String(i);option.textContent=nativeTracks[i].label||nativeTracks[i].language||("Subtitle "+(i+1));select.append(option)}
   const preferred=localStorage.getItem("novex_subtitle_language")||"";const preferredIndex=preferred?Array.from(nativeTracks).findIndex(track=>String(track.language||"").toLowerCase()===preferred.toLowerCase()||String(track.label||"").toLowerCase()===preferred.toLowerCase()):-1;
   select.hidden=nativeTracks.length<2;select.value=String(preferredIndex>=0?preferredIndex:-1);wrap.hidden=false;toggle.disabled=false;toggle.textContent=preferredIndex>=0?"CC On":"CC Off";if(preferredIndex>=0)nativeTracks[preferredIndex].mode="showing";const nativeSubtitleStatus=$("subtitleStatus");if(nativeSubtitleStatus)nativeSubtitleStatus.textContent=nativeTracks.length+" subtitle track"+(nativeTracks.length===1?"":"s")+" available"+(preferredIndex>=0?". Your saved language is enabled.":". Choose your preferred language.");
  };
  nativeTracks.addEventListener?.("addtrack",refreshNative);
  video.addEventListener("loadedmetadata",refreshNative,{once:true});
 }else{
  const Hls=(await import("https://esm.sh/hls.js@1.6.13")).default;
  if(!Hls.isSupported())throw Error("This browser does not support HLS playback. Try an updated Chrome, Firefox or Safari browser.");
  activeHls=new Hls({enableWorker:true,capLevelToPlayerSize:true});
  activeHls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED,populateSubtitleTracks);
  activeHls.on(Hls.Events.AUDIO_TRACKS_UPDATED,populateAudioTracks);
  activeHls.on(Hls.Events.LEVELS_UPDATED,populateQualityLevels);
  activeHls.on(Hls.Events.MANIFEST_PARSED,()=>{populateSubtitleTracks();populateQualityLevels();populateAudioTracks()});
  activeHls.loadSource(manifest);
  activeHls.attachMedia(video);
  activeHls.on(Hls.Events.ERROR,(_event,data)=>{
   if(data.fatal)$("watchStatus").textContent="Stream playback error. Please close the player and try again.";
  });
 }
 }
 video.onloadedmetadata=()=>{const speed=Number(localStorage.getItem("novex_playback_rate")||"1");video.playbackRate=[0.75,1,1.25,1.5,1.75,2].includes(speed)?speed:1;const speedSelect=$("playerSpeedSelect");if(speedSelect)speedSelect.value=String(video.playbackRate);const saved=progressRecords.find(x=>x.title_id===item.id&&(x.episode_id||null)===(episodeId||null)&&!x.completed);if(saved&&Number(saved.position_seconds)>10&&Number(saved.position_seconds)<(video.duration||Infinity)-5){video.currentTime=Number(saved.position_seconds);$("watchStatus").textContent="Resuming from "+Math.floor(saved.position_seconds/60)+"m "+(saved.position_seconds%60)+"s."}else $("watchStatus").textContent=payload.playback?.mp4?"Secure original MP4 playback ready.":activeAnalyticsSession?"Secure adaptive playback ready. Viewer analytics is active.":"Secure adaptive playback ready. Analytics session tracking is awaiting media-worker secret setup.";const playAttempt=video.play();if(playAttempt&&typeof playAttempt.catch==="function")playAttempt.catch(()=>{$("watchStatus").textContent="Episode is ready. Press Play to begin playback."})};
 video.onplay=()=>{if(activeAnalyticsSession&&!heartbeatTimer){heartbeatTimer=setInterval(()=>{if(!video.paused)sendAnalyticsHeartbeat(true)},15000)}};
 video.ontimeupdate=()=>{if(!video.paused)saveWatchProgress(false)};video.onpause=()=>{saveWatchProgress(true);sendAnalyticsHeartbeat(false)};video.onended=()=>saveWatchProgress(true,true);
 video.onerror=()=>{$("watchStatus").textContent="The video could not be loaded. Check your connection and try again."};
}
async function openPlayer(item){
 await saveWatchProgress(true);activeTitle=null;activeEpisodeId=null;clearVideo();activeTitle=item;
 $("watchTitle").textContent=item.title||"Now playing";
 const typeLabel=item.content_type==="anime"?"ANIME SERIES":item.content_type==="series"?"TV SERIES":item.content_type==="short_film"?"SHORT FILM":"FEATURE FILM";
 $("playerType").textContent=typeLabel;
 $("playerFeatureTitle").textContent=item.title||"Now playing";
 $("playerDescription").textContent=item.description||"Enjoy this title on Novex Stream. Your viewing progress is saved automatically.";
 $("railTitle").textContent=["series","anime"].includes(item.content_type)?"Episodes & seasons":"Feature presentation";
 $("railSubtitle").textContent=["series","anime"].includes(item.content_type)?"Choose an episode and continue your series.":"A hand-picked story, ready to stream."; 
 $("railEyebrow").textContent=["series","anime"].includes(item.content_type)?"EPISODE GUIDE":"NOW SHOWING";
 $("episodeControls").hidden=true;$("playerPrevEpisode").hidden=true;$("playerNextEpisode").hidden=true;
 $("movieControls").hidden=["series","anime"].includes(item.content_type);
 const poster=String(item.tmdb_poster_path||"");
 const art=item.poster_object_key?MEDIA_API+"/v1/artwork/"+item.id+"/poster?v="+encodeURIComponent(item.poster_object_key):poster.startsWith("/")&&/^\/[A-Za-z0-9_./-]+$/.test(poster)?"https://image.tmdb.org/t/p/w780"+poster:null;
 $("playerTitleArt").style.backgroundImage=art?'linear-gradient(0deg,#08090d88,#08090d22),url("'+art+'")':"radial-gradient(ellipse at 70% 25%,#82323d 0%,#381922 38%,#15151d 78%)";
 $("episodeCount").textContent="";
 $("watchDialog").showModal();
 $("watchStatus").textContent="Preparing playback…";
 if(["series","anime"].includes(item.content_type)){
  $("episodeControls").hidden=false;$("playerPrevEpisode").hidden=false;$("playerNextEpisode").hidden=false;
  $("watchStatus").textContent="Loading available episodes…";
  try{
   const seasons=await supabase.from("seasons").select("id,season_number,name").eq("title_id",item.id).order("season_number");
   if(seasons.error)throw seasons.error;
   const ids=(seasons.data||[]).map(x=>x.id);
   if(!ids.length)throw Error("No seasons or episodes have been added yet.");
   const episodes=await supabase.from("episodes").select("id,season_id,episode_number,title").in("season_id",ids).eq("is_published",true).order("episode_number");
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
   if(!select.options.length)throw Error("No episodes have been added yet.");$("episodeCount").textContent=select.options.length+" EPISODES";
   const resume=progressRecords.find(x=>x.title_id===item.id&&x.episode_id&&!x.completed&&select.querySelector("option[value='"+x.episode_id+"']"));
   if(resume)select.value=resume.episode_id;
   const firstEpisode=select.value;if(!firstEpisode)throw Error("No playable episodes are available yet.");
   $("watchStatus").textContent=resume?"Resuming your last episode…":"Starting the first available episode…";
   try{await requestPlayback(item,firstEpisode)}catch(playError){$("watchStatus").textContent=playError.message+" Choose an episode or retry playback.";}
  }catch(error){$("watchStatus").textContent=error.message}
 }else{
  try{await requestPlayback(item)}catch(error){$("watchStatus").textContent=error.message}
 }
}
function enterEpisodeLandscape(){
 const dialog=$("watchDialog"),video=$("watchVideo");
 const lockLandscape=()=>{try{const orientation=screen.orientation;if(orientation&&typeof orientation.lock==="function"){const result=orientation.lock("landscape");if(result&&typeof result.catch==="function")result.catch(()=>{})}}catch{}};
 if(document.fullscreenElement===dialog){lockLandscape();return}
 if(dialog.requestFullscreen){
  try{const request=dialog.requestFullscreen({navigationUI:"hide"});if(request&&typeof request.then==="function"){request.then(lockLandscape).catch(()=>{if(video&&typeof video.webkitEnterFullscreen==="function")video.webkitEnterFullscreen();else toast("Rotate your device to landscape for the best viewing experience.")})}else lockLandscape()}catch{if(video&&typeof video.webkitEnterFullscreen==="function")video.webkitEnterFullscreen();else toast("Rotate your device to landscape for the best viewing experience.")}
 }else if(video&&typeof video.webkitEnterFullscreen==="function"){video.webkitEnterFullscreen()}
 else{toast("Rotate your device to landscape for the best viewing experience.")}
}
$("downloadSelectedEpisode").addEventListener("click",()=>{const episodeId=$("watchEpisode").value;if(!activeTitle||!episodeId)return;requestMovieDownload(activeTitle,$("downloadSelectedEpisode"),episodeId)});
$("playSelectedEpisode").addEventListener("click",async()=>{
 const episodeId=$("watchEpisode").value;
 if(!activeTitle||!episodeId)return;
 enterEpisodeLandscape();
 try{await requestPlayback(activeTitle,episodeId)}catch(error){$("watchStatus").textContent=error.message}
});
$("subtitleToggle").addEventListener("click",()=>{
 const select=$("subtitleTrackSelect");if(!select.options.length)return;
 const current=Number(select.value);const next=current<0?0:-1;select.value=String(next);setSubtitleTrack(next);
});
$("subtitleTrackSelect").addEventListener("change",event=>setSubtitleTrack(event.target.value));
$("closeWatch").addEventListener("click",()=>$("watchDialog").close());
$("playerFullscreen").addEventListener("click",togglePlayerFullscreen);
$("playerQualitySelect").addEventListener("change",event=>{if(activeHls)activeHls.currentLevel=Number(event.target.value)});
$("playerSpeedSelect").addEventListener("change",event=>{const speed=Number(event.target.value);if([0.75,1,1.25,1.5,1.75,2].includes(speed)){$("watchVideo").playbackRate=speed;localStorage.setItem("novex_playback_rate",String(speed))}});
setupNovexPlayerControls();
$("watchDialog").addEventListener("keydown",handlePlayerKeyboard);
const syncPlayerFullscreenButtons=()=>{const dialog=$("watchDialog"),stage=dialog?.querySelector(".video-stage"),nativeFull=(document.fullscreenElement||document.webkitFullscreenElement)===stage||(document.fullscreenElement||document.webkitFullscreenElement)===dialog;if(stage?.classList.contains("is-expanded")&&!nativeFull)stage.classList.remove("is-expanded");const full=nativeFull||!!stage?.classList.contains("is-expanded");["playerFullscreen","playerStageFullscreen"].forEach(id=>{const button=$(id);if(button){button.textContent=full?"⤢":"⛶";button.title=full?"Exit fullscreen":"Expand player";button.setAttribute("aria-label",button.title)}})};document.addEventListener("fullscreenchange",syncPlayerFullscreenButtons);document.addEventListener("webkitfullscreenchange",syncPlayerFullscreenButtons);
window.addEventListener("resize",()=>{applyPlayerDeviceProfile()},{passive:true});
window.addEventListener("orientationchange",()=>{if(getPlayerDeviceMode()==="auto")applyPlayerDeviceProfile()},{passive:true});
$("watchDialog").addEventListener("close",()=>{const q=$("playerQualitySelect");if(q){q.replaceChildren();const o=document.createElement("option");o.value="-1";o.textContent="Auto";q.append(o);q.disabled=true}});
applyPlayerDeviceProfile();

$("watchDialog").addEventListener("close",()=>{const full=document.fullscreenElement||document.webkitFullscreenElement;if(full&&$("watchDialog").contains(full)){if(document.exitFullscreen)document.exitFullscreen().catch(()=>{});else if(document.webkitExitFullscreen)document.webkitExitFullscreen();}const stage=$("watchDialog").querySelector(".video-stage");stage?.classList.remove("is-expanded");try{screen.orientation?.unlock?.()}catch{}saveWatchProgress(true);if(heartbeatTimer){clearInterval(heartbeatTimer);heartbeatTimer=null}activeAnalyticsSession=null;analyticsAccessToken=null;activeTitle=null;activeEpisodeId=null;clearVideo()});
async function start(){
 try{
  const authResult=await withTimeout(supabase.auth.getSession(),10000,"Account connection is taking longer than expected. Please refresh and try again.");
  const{data,error}=authResult;
  if(error)throw error;
  if(!data.session){location.replace("./auth/");return}
  session=data.session;
  $("avatar").textContent=(session.user.email||"N").slice(0,1).toUpperCase();
 }catch(error){
  $("status").textContent=error.message||"Could not connect to your Novex account. Please refresh to try again.";
  toast($("status").textContent);
  render();
  return;
 }
 try{
  const data=await api("/v1/catalog",12000);
  catalog=Array.isArray(data)?data:[];
  $("status").textContent="";
  render();
 }catch(error){
  $("status").textContent=error.message||"Catalogue connection failed. Please refresh to try again.";
  toast($("status").textContent);
  render();
  return;
 }
 const backgroundTasks=[
  (async()=>{const metricResult=await supabase.rpc("get_public_hero_metrics");if(metricResult.error)throw metricResult.error;(metricResult.data||[]).forEach(row=>heroMetrics[row.title_id]={play_starts:Number(row.play_starts||0),average_rating:Number(row.average_rating||0),rating_count:Number(row.rating_count||0)})})(),
  loadRatings(),
  (async()=>{const [w,f,p]=await Promise.all([api("/v1/watchlist"),api("/v1/favorites"),supabase.from("watch_progress").select("title_id,episode_id,position_seconds,duration_seconds,completed,updated_at").eq("user_id",session.user.id)]);if(p.error)throw p.error;watchlist=w.map(x=>x.title_id).filter(Boolean);favorites=f.map(x=>x.title_id).filter(Boolean);await expireContinueWatching(p.data||[])})()
 ];
 const settled=await Promise.allSettled(backgroundTasks);
 settled.forEach((result,index)=>{if(result.status==="rejected")console.warn("Novex optional startup data unavailable",index,result.reason)});
 render();
 const requestedWatchId=new URLSearchParams(location.search).get("watch");const requestedTitle=requestedWatchId&&catalog.find(item=>item.id===requestedWatchId);if(requestedTitle)openPlayer(requestedTitle);
 if(continueExpiryTimer)clearInterval(continueExpiryTimer);
 continueExpiryTimer=window.setInterval(()=>{if(session&&progressRecords.length){expireContinueWatching(progressRecords).then(()=>{if(view==="home"||view==="continue")render()}).catch(error=>console.warn("Novex Continue Watching expiry could not be synced",error))}},5*60*1000);
 if(heroTimer)clearInterval(heroTimer);
 heroTimer=setInterval(()=>{if(document.visibilityState==="visible"&&heroItems.length>1){heroIndex=(heroIndex+1)%heroItems.length;renderHero()}},30000);
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&heroItems.length)renderHero()});
 supabase.auth.onAuthStateChange((_event,next)=>{session=next;if(!next)location.replace("./auth/")});
}
function setView(v,f="all"){view=v;filter=f;document.querySelectorAll(".nav").forEach(b=>b.classList.toggle("active",b.dataset.view===v||(b.dataset.filter===f&&f!=="all")));document.querySelectorAll(".filter").forEach(b=>b.classList.toggle("active",b.dataset.filter===f));$("crumb").textContent=v==="home"?(f==="all"?"HOME":f.toUpperCase()):v.toUpperCase();$("sidebar").classList.remove("open");render()}document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>setView(b.dataset.view)));document.querySelectorAll("[data-filter]").forEach(b=>b.addEventListener("click",()=>setView("home",b.dataset.filter)));$("search").addEventListener("input",()=>{render();renderSearchSuggestions()});$("search").addEventListener("focus",renderSearchSuggestions);$("search").addEventListener("keydown",event=>{if(event.key==="Escape"){closeSearchSuggestions();$("search").blur()}else if(event.key==="Enter"){const q=$("search").value.trim().toLowerCase();const first=catalog.find(item=>[item.title,item.description,item.genre,item.content_type].filter(Boolean).join(" ").toLowerCase().includes(q));if(first){event.preventDefault();closeSearchSuggestions();openPlayer(first)}}});$("clearSearch").addEventListener("click",()=>{$("search").value="";render();closeSearchSuggestions();$("search").focus()});document.addEventListener("pointerdown",event=>{if(!$("searchShell").contains(event.target))closeSearchSuggestions()});$("browseFromDownloads").addEventListener("click",()=>{setView("home","all");$("catalogue").scrollIntoView({behavior:"smooth"})});$("menu").addEventListener("click",()=>$("sidebar").classList.toggle("open"));$("account").addEventListener("click",()=>toast(session?.user?.email||"Novex account"));$("signout").addEventListener("click",async()=>{await supabase.auth.signOut();location.href="./auth/"});start();
const novexSplash=document.getElementById("novexSplash");if(novexSplash){let splashDismissed=false;const dismissNovexSplash=()=>{if(splashDismissed)return;splashDismissed=true;novexSplash.classList.add("is-hidden");window.setTimeout(()=>novexSplash.remove(),700)};if(document.readyState==="complete")window.setTimeout(dismissNovexSplash,500);else window.addEventListener("load",()=>window.setTimeout(dismissNovexSplash,500),{once:true});window.setTimeout(dismissNovexSplash,1800)}
if("serviceWorker" in navigator && location.protocol==="https:"){window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js",{scope:"./"}).catch(error=>console.warn("Novex offline shell unavailable",error)),{once:true});}
