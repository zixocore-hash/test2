const API = () => `${(window.APP_CONFIG?.SUPABASE_URL||"").replace(/\/$/,"")}/functions/v1/friendship-api`;
const configured = () => !!(window.APP_CONFIG?.SUPABASE_URL && window.APP_CONFIG?.SUPABASE_ANON_KEY);
const $ = id => document.getElementById(id);
const views = ["home","create","take","dashboard"];
let builder = [], activeQuiz = null, current = 0, picks = [], pendingScore = null, pendingAnswers = null, ownerToken = localStorage.getItem("friendship_owner_token") || "";
let lastResults = [];

function showView(id){views.forEach(v=>$(v).classList.toggle("hidden",v!==id));document.querySelectorAll(".nav-btn").forEach(b=>b.classList.toggle("active",b.dataset.view===id));window.scrollTo({top:0,behavior:"smooth"});}
document.querySelectorAll(".nav-btn").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.view)));
$("heroCreate").onclick=()=>{showView("create");if(!builder.length)addQuestion();};
$("heroDemo").onclick=()=>loadDemo();
$("addQuestion").onclick=()=>addQuestion();
$("publishQuiz").onclick=createQuiz;
$("loadDashboard").onclick=loadDashboard;
$("refreshDashboard").onclick=loadDashboard;
$("beginQuiz").onclick=beginQuiz;
$("prevQuestion").onclick=()=>{if(current>0){current--;renderQuestion();}};
$("nextQuestion").onclick=nextQuestion;
$("saveResult").onclick=submitResult;
$("shareScore").onclick=shareScore;
$("closeModal").onclick=closeModal;$("modalDone").onclick=closeModal;
function notice(id,msg,type=""){const el=$(id);el.textContent=msg;el.className="notice "+type;}
function addQuestion(data={}){if(builder.length>=20)return;builder.push({q:data.q||"",options:data.options||["","","",""],correct:data.correct??0});renderBuilder();}
function renderBuilder(){
 $("questionCount").textContent=`${builder.length} / 20`;
 $("builderQuestions").innerHTML=builder.map((q,i)=>`<div class="question-editor" data-q="${i}"><div class="editor-top"><b>ВОПРОС ${i+1}</b><button class="remove-question" data-remove="${i}" ${builder.length<=5?"disabled":""}>Удалить ×</button></div><input class="input q-text" maxlength="150" placeholder="Например: Какой мой любимый жанр музыки?" value="${esc(q.q)}"><div class="options-wrap">${q.options.map((o,j)=>`<div class="option-editor"><input class="input option-text" maxlength="90" placeholder="Вариант ${j+1}" value="${esc(o)}"><label class="correct-choice"><input type="radio" name="correct-${i}" value="${j}" ${q.correct===j?"checked":""}> Верный</label></div>`).join("")}</div>${q.options.length<4?`<button class="add-option" data-add-option="${i}">＋ Добавить вариант</button>`:""}</div>`).join("");
 document.querySelectorAll(".q-text").forEach(el=>el.oninput=()=>{builder[Number(el.closest("[data-q]").dataset.q)].q=el.value;});
 document.querySelectorAll(".option-text").forEach(el=>el.oninput=()=>{const card=el.closest("[data-q]"),i=Number(card.dataset.q),j=[...card.querySelectorAll(".option-text")].indexOf(el);builder[i].options[j]=el.value;});
 document.querySelectorAll('input[type="radio"][name^="correct-"]').forEach(el=>el.onchange=()=>{builder[Number(el.name.split("-")[1])].correct=Number(el.value);});
 document.querySelectorAll("[data-remove]").forEach(el=>el.onclick=()=>{builder.splice(Number(el.dataset.remove),1);renderBuilder();});
 document.querySelectorAll("[data-add-option]").forEach(el=>el.onclick=()=>{const q=builder[Number(el.dataset.addOption)];if(q.options.length<4)q.options.push("");renderBuilder();});
}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function validateBuilder(){
 if(builder.length<5||builder.length>20)return "Добавь от 5 до 20 вопросов.";
 for(let i=0;i<builder.length;i++){const q=builder[i];if(!q.q.trim())return `Напиши текст вопроса №${i+1}.`;if(q.options.length<2)return `В вопросе №${i+1} должно быть минимум 2 варианта.`;if(q.options.some(o=>!o.trim()))return `Заполни все варианты в вопросе №${i+1}.`;if(new Set(q.options.map(o=>o.trim().toLowerCase())).size!==q.options.length)return `В вопросе №${i+1} есть одинаковые варианты.`;}
 return "";
}
function randomToken(){const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);return [...bytes].map(b=>b.toString(16).padStart(2,"0")).join("");}
async function api(action,payload={}){if(!configured())throw new Error("Сначала подключи Supabase в config.js. Инструкция — в README.");const res=await fetch(API(),{method:"POST",headers:{"Content-Type":"application/json","apikey":APP_CONFIG.SUPABASE_ANON_KEY,"Authorization":`Bearer ${APP_CONFIG.SUPABASE_ANON_KEY}`},body:JSON.stringify({action,...payload})});const data=await res.json().catch(()=>({error:"Сервер вернул некорректный ответ."}));if(!res.ok)throw new Error(data.error||"Ошибка сервера.");return data;}
async function createQuiz(){
 const err=validateBuilder();if(err){notice("createNotice",err,"error");return;}
 const title=$("quizTitle").value.trim()||"Тест на дружбу",owner=$("ownerName").value.trim()||"Друг";
 const token=randomToken();const payload={title,owner_name:owner,questions:builder.map(q=>({question:q.q.trim(),options:q.options.map(x=>x.trim()),correct_index:q.correct}))};
 $("publishQuiz").disabled=true;$("publishQuiz").textContent="Создаём…";
 try{
  const result=await api("create_quiz",{owner_token:token,quiz:payload});
  ownerToken=token;localStorage.setItem("friendship_owner_token",token);
  const link=`${location.origin}${location.pathname}?quiz=${encodeURIComponent(result.quiz_id)}`;
  showModal("Твой тест готов!",`Ссылка создана. Отправь её друзьям — их результаты появятся в твоём кабинете.`,`<div class="secret-box"><b>Ссылка для друзей</b><br>${esc(link)} <button onclick="copyText('${link}')">Копировать</button></div><div class="secret-box"><b>Секретный ключ владельца</b><br>${token} <button onclick="copyText('${token}')">Копировать</button></div><p class="tiny">Сохрани ключ владельца в надёжном месте. Он нужен для просмотра ответов. Если потеряешь его, восстановить доступ будет нельзя.</p>`);
  $("createNotice").textContent="";builder=[];
 }catch(e){notice("createNotice",e.message,"error");}
 finally{$("publishQuiz").disabled=false;$("publishQuiz").innerHTML='Создать ссылку <span>→</span>';}
}
window.copyText=async text=>{try{await navigator.clipboard.writeText(text);alert("Скопировано!");}catch(e){prompt("Скопируй вручную:",text);}};
function showModal(title,text,extra=""){$("modalTitle").textContent=title;$("modalText").textContent=text;$("modalExtra").innerHTML=extra;$("modal").classList.remove("hidden");}
function closeModal(){$("modal").classList.add("hidden");}
async function loadQuiz(id){
 try{const data=await api("get_quiz",{quiz_id:id});activeQuiz=data.quiz;current=0;picks=Array(activeQuiz.questions.length).fill(null);$("takeTitle").textContent=activeQuiz.title;$("takeDescription").textContent=`Тест от ${activeQuiz.owner_name||"твоего друга"}. Ответь на ${activeQuiz.questions.length} вопросов.`;showView("take");$("quizIntro").classList.remove("hidden");$("questionPane").classList.add("hidden");$("finishPane").classList.add("hidden");}
 catch(e){showView("home");showModal("Не удалось открыть тест",e.message);}
}
function beginQuiz(){$("quizIntro").classList.add("hidden");$("questionPane").classList.remove("hidden");renderQuestion();}
function renderQuestion(){
 const q=activeQuiz.questions[current],total=activeQuiz.questions.length;
 $("stepLabel").textContent=`${current+1} / ${total}`;$("progressFill").style.width=`${(current+1)/total*100}%`;$("questionNumber").textContent=`ВОПРОС ${current+1}`;$("questionText").textContent=q.question;
 $("answerOptions").innerHTML=q.options.map((o,i)=>`<label class="option ${picks[current]===i?"selected":""}"><input type="radio" name="take-answer" value="${i}" ${picks[current]===i?"checked":""}><span>${esc(o)}</span></label>`).join("");
 document.querySelectorAll('input[name="take-answer"]').forEach(el=>el.onchange=()=>{picks[current]=Number(el.value);renderQuestion();});
 $("prevQuestion").style.visibility=current===0?"hidden":"visible";$("nextQuestion").textContent=current===total-1?"Завершить ✓":"Далее →";
}
function nextQuestion(){if(picks[current]===null){notice("submitNotice","Выбери вариант ответа, чтобы продолжить.","error");return;}if(current<activeQuiz.questions.length-1){current++;renderQuestion();}else finishQuiz();}
function finishQuiz(){
 const correct=activeQuiz.questions.reduce((n,q,i)=>n+(picks[i]===q.correct_index?1:0),0);pendingScore=Math.round(correct/activeQuiz.questions.length*100);pendingAnswers=[...picks];
 $("questionPane").classList.add("hidden");$("finishPane").classList.remove("hidden");$("finalScore").textContent=pendingScore+"%";
 const title=pendingScore>=90?"Ты знаешь меня почти идеально!":pendingScore>=70?"Очень хороший результат!":pendingScore>=40?"Есть неплохая база!":"Похоже, нам есть что обсудить!";
 $("finalHeading").textContent=title;$("finalCopy").textContent=`Ты угадал(а) ${correct} из ${activeQuiz.questions.length} ответов. Помни: это просто игра — дружбу нельзя измерить процентами.`;$("submitNotice").textContent="";
}
async function submitResult(){
 const name=$("friendName").value.trim()||"Аноним";$("saveResult").disabled=true;$("saveResult").textContent="Сохраняем…";
 try{await api("submit_result",{quiz_id:activeQuiz.id,friend_name:name,answers:pendingAnswers});notice("submitNotice","Результат сохранён! Спасибо за участие ❤️","success");$("saveResult").textContent="Сохранено ✓";}
 catch(e){notice("submitNotice",e.message,"error");$("saveResult").disabled=false;$("saveResult").textContent="Попробовать ещё раз";}
}
async function shareScore(){const text=`Я прошёл(ла) тест «${activeQuiz.title}» и набрал(а) ${pendingScore}%! Проверь себя: ${location.href}`;if(navigator.share){try{await navigator.share({title:activeQuiz.title,text});}catch(e){}}else await copyText(text);}
async function loadDashboard(){
 const token=$("ownerToken").value.trim()||ownerToken;if(!token){notice("dashboardNotice","Вставь секретный ключ владельца.","error");return;}
 $("loadDashboard").disabled=true;$("loadDashboard").textContent="Загружаем…";
 try{const data=await api("owner_results",{owner_token:token});ownerToken=token;localStorage.setItem("friendship_owner_token",token);lastResults=data.results;$("dashboardContent").classList.remove("hidden");$("dashQuizTitle").textContent=data.quiz.title;$("dashCount").textContent=`${data.results.length} прохождений`;renderLeaderboard(data.results);notice("dashboardNotice","Доступ подтверждён.","success");}
 catch(e){notice("dashboardNotice",e.message,"error");}
 finally{$("loadDashboard").disabled=false;$("loadDashboard").textContent="Открыть мои результаты";}
}
function renderLeaderboard(results){
 $("leaderboard").innerHTML=results.length?results.map((r,i)=>`<div class="leader-row"><div class="rank ${i===0?"gold":i===1?"silver":i===2?"bronze":""}">${i+1}</div><div><div class="leader-name">${esc(r.friend_name)}</div><div class="leader-date">${new Date(r.created_at).toLocaleString("ru-RU")}</div><button class="details-btn" data-details="${i}">Посмотреть ответы</button></div><div class="leader-score">${r.score}%</div></div>`).join(""):`<div class="empty-state">Пока никто не прошёл твой тест.<br>Отправь друзьям ссылку — здесь появятся результаты ♡</div>`;
 document.querySelectorAll("[data-details]").forEach(b=>b.onclick=()=>{const r=results[Number(b.dataset.details)],el=b.closest(".leader-row");const old=el.querySelector(".answer-details");if(old){old.remove();return;}const details=document.createElement("div");details.className="answer-details";details.innerHTML=activeQuizForDashboard.questions.map((q,i)=>`<b>${i+1}. ${esc(q.question)}</b><br>Ответ: ${esc(q.options[r.answers[i]]??"—")}<br>`).join("");el.appendChild(details);});
}
let activeQuizForDashboard=null;
async function loadDashboard(){
 const token=$("ownerToken").value.trim()||ownerToken;if(!token){notice("dashboardNotice","Вставь секретный ключ владельца.","error");return;}
 $("loadDashboard").disabled=true;$("loadDashboard").textContent="Загружаем…";
 try{const data=await api("owner_results",{owner_token:token});ownerToken=token;localStorage.setItem("friendship_owner_token",token);activeQuizForDashboard=data.quiz;lastResults=data.results;$("dashboardContent").classList.remove("hidden");$("dashQuizTitle").textContent=data.quiz.title;$("dashCount").textContent=`${data.results.length} прохождений`;renderLeaderboard(data.results);notice("dashboardNotice","Доступ подтверждён.","success");}
 catch(e){notice("dashboardNotice",e.message,"error");}
 finally{$("loadDashboard").disabled=false;$("loadDashboard").textContent="Открыть мои результаты";}
}
function loadDemo(){
 const sample=[{q:"Какой формат отдыха мне ближе?",options:["Поиграть дома","Прогуляться","Посмотреть фильм","Поехать куда-нибудь"],correct:0},{q:"Что я чаще выбираю?",options:["Чай","Кофе","Сок","Воду"],correct:1},{q:"Как я отношусь к мемам?",options:["Обожаю","Нормально","Редко смотрю","Не понимаю"],correct:0},{q:"Что для меня важнее?",options:["Честность","Популярность","Дорогие подарки","Соревнование"],correct:0},{q:"Какой вечер звучит лучше?",options:["Игры с друзьями","Уборка","Учёба без перерыва","Ранний сон"],correct:0}];
 activeQuiz={id:"demo",title:"Демо: насколько хорошо ты меня знаешь?",owner_name:"Демо",questions:sample.map(q=>({question:q.q,options:q.options,correct_index:q.correct}))};current=0;picks=Array(5).fill(null);$("takeTitle").textContent=activeQuiz.title;$("takeDescription").textContent="Это демонстрационный тест — попробуй пройти его.";showView("take");$("quizIntro").classList.remove("hidden");$("questionPane").classList.add("hidden");$("finishPane").classList.add("hidden");
}
function init(){
 const params=new URLSearchParams(location.search),id=params.get("quiz");
 if(id)loadQuiz(id);else if(ownerToken){$("ownerToken").value=ownerToken;}
}
init();