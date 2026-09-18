// =====================================================
// GeoTrust AI Frontend Controller
// SIH Final Version
// Backend: http://127.0.0.1:8000
// =====================================================

const API_URL = "http://127.0.0.1:8000";

const analyzeButton=document.getElementById("analyzeButton");
const loadingMessage=document.getElementById("loadingMessage");

const comparisonContainer=document.getElementById("comparisonContainer");
const beforeWrapper=document.getElementById("beforeWrapper");
const beforeImage=document.getElementById("beforeImage");
const afterImage=document.getElementById("afterImage");
const sliderHandle=document.getElementById("sliderHandle");

const overlayContainer=document.getElementById("overlayContainer");
const overlayBase=document.getElementById("overlayBase");
const overlayMask=document.getElementById("overlayMask");
const opacitySlider=document.getElementById("opacitySlider");
const opacityValue=document.getElementById("opacityValue");

// Score Ring

function animateScore(score){

const circle=document.getElementById("progressCircle");

const circumference=565;

circle.style.strokeDashoffset=
circumference*(1-score/100);

}

// Slider

function initializeSlider(){

let dragging=false;

function update(clientX){

const rect=comparisonContainer.getBoundingClientRect();

let x=clientX-rect.left;

x=Math.max(0,Math.min(rect.width,x));

beforeWrapper.style.width=x+"px";

sliderHandle.style.left=x+"px";

}

sliderHandle.onpointerdown=e=>{

dragging=true;

sliderHandle.setPointerCapture(e.pointerId);

};

window.onpointermove=e=>{

if(dragging)update(e.clientX);

};

window.onpointerup=()=>{

dragging=false;

};

comparisonContainer.onclick=e=>{

update(e.clientX);

};

beforeWrapper.style.width="50%";
sliderHandle.style.left="50%";

}

opacitySlider.oninput=()=>{

overlayMask.style.opacity=opacitySlider.value/100;

opacityValue.textContent=opacitySlider.value+"%";

};

async function loadAnalysis(){

const t1=document.getElementById("t1").files[0];
const t2=document.getElementById("t2").files[0];
const t3=document.getElementById("t3").files[0];
const t4=document.getElementById("t4").files[0];

if(!t1||!t2||!t3||!t4){

loadingMessage.innerHTML="❌ Please upload all four satellite images.";

return false;

}

loadingMessage.innerHTML="🛰️ Analyzing satellite imagery...";

const formData=new FormData();

formData.append("t1",t1);
formData.append("t2",t2);
formData.append("t3",t3);
formData.append("t4",t4);

try{

const response=await fetch(`${API_URL}/analysis`,{

method:"POST",

body:formData

});

const data=await response.json();

if(!response.ok){

throw new Error(data.detail||"GeoTrust analysis failed.");

}

// Score

document.getElementById("score").textContent=data.geotrust_score;

animateScore(data.geotrust_score);

document.getElementById("status").textContent=data.status;

// Metrics

document.getElementById("firstAppearance").textContent=data.first_appearance;

document.getElementById("persistence").textContent=data.persistence+"%";

document.getElementById("confidence").textContent=data.model_confidence+"%";

document.getElementById("spatial").textContent=data.spatial_consistency+"%";

document.getElementById("quality").textContent=data.image_quality+"%";

// Comparison

beforeImage.src=API_URL+data.images.t1;
afterImage.src=API_URL+data.images.t4;

comparisonContainer.style.display="block";

await Promise.all([
beforeImage.decode().catch(()=>{}),
afterImage.decode().catch(()=>{})
]);

initializeSlider();

// Overlay

overlayContainer.style.display="block";

overlayBase.src=API_URL+data.images.t4;

overlayMask.src=API_URL+data.mask_urls.t4;

overlayMask.style.opacity=opacitySlider.value/100;

// Satellite Gallery

document.getElementById("galleryT1").src=API_URL+data.images.t1;
document.getElementById("galleryT2").src=API_URL+data.images.t2;
document.getElementById("galleryT3").src=API_URL+data.images.t3;
document.getElementById("galleryT4").src=API_URL+data.images.t4;

// Mask Gallery

document.getElementById("maskT1").src=API_URL+data.mask_urls.t1;
document.getElementById("maskT2").src=API_URL+data.mask_urls.t2;
document.getElementById("maskT3").src=API_URL+data.mask_urls.t3;
document.getElementById("maskT4").src=API_URL+data.mask_urls.t4;

// Timeline

const timeline=document.getElementById("timeline");

timeline.innerHTML="";

data.timeline.forEach(item=>{

const card=document.createElement("div");

card.className="timeline-card";

card.innerHTML=`
<h3>${item.time}</h3>
<p>${item.status}</p>
`;

timeline.appendChild(card);

});

loadingMessage.innerHTML="✅ Analysis Complete.";

return true;

}

catch(error){

console.error(error);

loadingMessage.innerHTML="❌ "+error.message;

return false;

}

}

analyzeButton.onclick=async()=>{

analyzeButton.disabled=true;

analyzeButton.textContent="ANALYZING...";

const success=await loadAnalysis();

if(success){

analyzeButton.textContent="RUN ANALYSIS AGAIN";

}

else{

analyzeButton.textContent="TRY AGAIN";

}

analyzeButton.disabled=false;

};