/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

var LeaderoReact;
var _globeRAF = 0;
var _XHTML = "http://www.w3.org/1999/xhtml";
var _SVG = "http://www.w3.org/2000/svg";

function showGlobeSpinner() {
  var container = document.getElementById("leadero-pane-chat");
  if (!container) return;

  var wrapper = document.createElementNS(_XHTML, "div");
  wrapper.style.cssText = "flex:1;display:flex;align-items:center;justify-content:center;";
  var svg = document.createElementNS(_SVG, "svg");
  svg.setAttribute("id", "leadero-globe");
  svg.setAttribute("width", "200");
  svg.setAttribute("height", "200");
  svg.setAttribute("viewBox", "0 0 200 200");
  wrapper.appendChild(svg);
  container.appendChild(wrapper);

  var style = document.createElementNS(_XHTML, "style");
  style.textContent =
    "@keyframes leadero-orbit-spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}" +
    "@keyframes leadero-orbit-pulse{0%,100%{opacity:0.3}50%{opacity:1}}";
  document.documentElement.appendChild(style);

  var cx=100,cy=100,r=70,oR=84,stroke="#888888";
  function mkEl(tag,attrs){var el=document.createElementNS(_SVG,tag);for(var k in attrs)el.setAttribute(k,attrs[k]);return el;}
  function proj(lon,lat,rot){var lr=lon*Math.PI/180,pr=lat*Math.PI/180,r0=rot*Math.PI/180;var cosC=Math.cos(pr)*Math.cos(lr-r0);return{vis:cosC>0,x:Math.cos(pr)*Math.sin(lr-r0),y:-Math.sin(pr)};}
  var C=[[-130,50],[-125,55],[-120,60],[-115,63],[-100,65],[-90,68],[-80,70],[-70,68],[-65,62],[-60,55],[-65,48],[-68,44],[-70,42],[-75,38],[-78,35],[-82,30],[-82,25],[-85,28],[-90,30],[-95,28],[-97,26],[-100,28],[-105,32],[-110,32],[-115,34],[-120,35],[-122,38],[-124,42],[-126,46],[-130,50]];
  var SA=[[-80,10],[-75,12],[-70,12],[-62,10],[-55,6],[-50,3],[-45,-2],[-40,-5],[-35,-8],[-35,-12],[-38,-16],[-40,-20],[-42,-23],[-46,-24],[-48,-28],[-50,-30],[-52,-33],[-55,-35],[-58,-38],[-62,-40],[-65,-43],[-68,-48],[-70,-52],[-72,-50],[-73,-46],[-74,-42],[-72,-38],[-70,-35],[-70,-30],[-72,-25],[-75,-20],[-77,-15],[-80,-5],[-78,0],[-75,5],[-80,10]];
  var EU=[[-10,36],[-8,38],[-10,40],[-8,43],[-2,44],[0,44],[3,43],[5,44],[3,46],[0,48],[-2,49],[-5,48],[-8,48],[-10,50],[-6,52],[-3,54],[2,52],[5,52],[8,54],[10,55],[12,55],[14,54],[16,54],[18,56],[20,58],[22,60],[25,62],[28,65],[30,68],[28,70],[22,70],[18,68],[14,66],[10,64],[8,60],[6,58],[4,56],[2,54],[0,52],[-2,50],[-5,48],[-8,46],[-8,44],[-6,42],[-3,40],[0,38],[2,36],[0,35],[-5,36],[-10,36]];
  var AF=[[-15,30],[-17,22],[-17,15],[-16,12],[-12,8],[-8,5],[-5,5],[0,5],[5,4],[8,4],[10,2],[10,0],[12,-2],[15,-4],[18,-5],[22,-5],[28,-8],[32,-10],[36,-12],[40,-15],[42,-18],[44,-22],[42,-25],[38,-28],[35,-30],[32,-33],[28,-34],[25,-33],[22,-30],[18,-28],[15,-25],[12,-18],[12,-12],[10,-8],[8,-4],[5,0],[3,4],[0,5],[-5,5],[-8,8],[-12,10],[-15,12],[-17,15],[-17,22],[-15,30]];
  var AS=[[28,40],[32,38],[35,36],[38,34],[40,32],[42,28],[45,25],[48,22],[50,18],[55,15],[58,12],[62,10],[65,8],[68,10],[72,12],[75,15],[78,18],[80,15],[82,12],[85,15],[88,18],[90,22],[92,20],[95,18],[98,16],[100,14],[102,12],[104,10],[106,12],[108,16],[110,20],[112,22],[115,25],[118,28],[120,30],[122,32],[125,34],[128,36],[130,38],[132,40],[134,42],[138,44],[140,46],[142,48],[145,50],[148,52],[150,55],[155,58],[160,60],[165,62],[170,65],[175,68],[180,70],[170,72],[160,72],[150,70],[140,68],[130,65],[120,62],[110,60],[100,58],[90,55],[80,52],[70,50],[60,48],[50,45],[42,42],[38,40],[35,42],[32,44],[30,42],[28,40]];
  var AU=[[115,-15],[118,-18],[120,-22],[122,-25],[125,-28],[128,-30],[132,-32],[135,-34],[138,-36],[140,-38],[142,-38],[145,-38],[148,-36],[150,-34],[152,-30],[153,-28],[152,-25],[150,-22],[148,-20],[145,-16],[142,-14],[140,-12],[138,-12],[135,-13],[132,-14],[128,-14],[125,-14],[122,-15],[118,-15],[115,-15]];
  var GL=[[-55,60],[-50,62],[-45,64],[-40,66],[-35,68],[-25,70],[-20,72],[-18,75],[-20,78],[-25,80],[-35,82],[-42,82],[-48,80],[-52,78],[-55,75],[-58,72],[-55,68],[-55,60]];
  var all=[C,SA,EU,AF,AS,AU,GL];
  svg.appendChild(mkEl("ellipse",{cx:cx,cy:cy,rx:oR,ry:oR*0.3,fill:"none",stroke:stroke,"stroke-width":"0.8","stroke-dasharray":"2 3",opacity:"0.4"}));
  var oG=mkEl("g",{style:"animation:leadero-orbit-spin 3s linear infinite;transform-origin:"+cx+"px "+cy+"px"});
  oG.appendChild(mkEl("circle",{cx:cx+oR,cy:cy,r:"3",fill:stroke,opacity:"0.8",style:"animation:leadero-orbit-pulse 1.5s ease-in-out infinite"}));
  svg.appendChild(oG);
  svg.appendChild(mkEl("circle",{cx:cx,cy:cy,r:r,fill:"#ffffff",stroke:stroke,"stroke-width":"1"}));
  [30,-30,60,-60].forEach(function(lat){var phi=lat*Math.PI/180,ry2=r*Math.cos(phi),yo=-r*Math.sin(phi);svg.appendChild(mkEl("ellipse",{cx:cx,cy:cy+yo,rx:ry2*0.92,ry:ry2*0.25,fill:"none",stroke:stroke,"stroke-width":"0.4",opacity:"0.2"}));});
  svg.appendChild(mkEl("ellipse",{cx:cx,cy:cy,rx:r*0.08,ry:r,fill:"none",stroke:stroke,"stroke-width":"0.4",opacity:"0.2"}));
  svg.appendChild(mkEl("ellipse",{cx:cx,cy:cy,rx:r,ry:r*0.08,fill:"none",stroke:stroke,"stroke-width":"0.5",opacity:"0.3"}));
  var cPath=mkEl("path",{fill:stroke,opacity:"0.7"});
  svg.appendChild(cPath);
  svg.appendChild(mkEl("circle",{cx:cx-r*0.25,cy:cy-r*0.25,r:r*0.15,fill:"white",opacity:"0.15"}));
  var rot=0;
  function draw(){var d="";all.forEach(function(pts){var vis=pts.map(function(p){return proj(p[0],p[1],rot)}).filter(function(p){return p.vis});if(vis.length<3)return;vis.forEach(function(p,i){var sx=cx+p.x*r,sy=cy+p.y*r;d+=(i===0?"M":"L")+sx.toFixed(1)+","+sy.toFixed(1);});d+="Z";});cPath.setAttribute("d",d);rot+=0.3;if(rot>360)rot-=360;_globeRAF=requestAnimationFrame(draw);}
  draw();
}

function stopGlobeSpinner() {
  if (_globeRAF) cancelAnimationFrame(_globeRAF);
  _globeRAF = 0;
}

async function onLoad() {
  try { showGlobeSpinner(); } catch (e) {}
  await Zotero.initializationPromise;
  await Zotero.uiReadyPromise;

  Zotero.UIProperties.registerRoot(document.documentElement);

  window.addEventListener("keydown", function (event) {
    var isMac = Zotero.isMac;
    var isClose = isMac
      ? (event.key === "w" && event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey)
      : (event.key === "w" && event.ctrlKey && !event.altKey && !event.shiftKey);
    if (isClose) {
      event.preventDefault();
      window.close();
    }
  });

  var sessionInfo = window.__leaderoSession || {};
  var sessionId = sessionInfo.sessionId || "(empty)";
  var soulId = sessionInfo.soulId || "(empty)";

  var container = document.getElementById("leadero-pane-chat");
  if (!container) return;

  function tryRender() {
    LeaderoReact = mainWindow.LeaderoReact;
    if (!LeaderoReact || typeof LeaderoReact.renderChatWindow !== "function") return;

    try {
      stopGlobeSpinner();
      // Bridge transport: React bundle runs in mainWindow's JS context,
      // but ChatWindowBridge sets __bridgeTransport on this chat window.
      // Store transports per-session to avoid cross-window contamination
      // when multiple chat windows are open simultaneously.
      if (window.__bridgeTransport && mainWindow) {
        if (!mainWindow.__bridgeTransports) mainWindow.__bridgeTransports = {};
        mainWindow.__bridgeTransports[sessionId] = window.__bridgeTransport;
        mainWindow.__bridgeTransport = window.__bridgeTransport;
      }
      if (window.leaderoAPI && mainWindow) {
        if (!mainWindow.__leaderoAPIs) mainWindow.__leaderoAPIs = {};
        mainWindow.__leaderoAPIs[sessionId] = window.leaderoAPI;
        mainWindow.leaderoAPI = window.leaderoAPI;
      }

      LeaderoReact.renderChatWindow(container, { sessionId: sessionId, soulId: soulId });
    } catch (e) {
      // XUL-safe error display (no innerHTML)
      while (container.firstChild) container.removeChild(container.firstChild);
      var errDiv = document.createElementNS(_XHTML, "div");
      errDiv.style.cssText = "padding:20px;color:red;";
      var msg = document.createElementNS(_XHTML, "div");
      msg.textContent = "React render error: " + e.message;
      errDiv.appendChild(msg);
      if (e.stack) {
        var pre = document.createElementNS(_XHTML, "pre");
        pre.textContent = e.stack;
        pre.style.cssText = "margin-top:8px;font-size:12px;white-space:pre-wrap;";
        errDiv.appendChild(pre);
      }
      container.appendChild(errDiv);
    }
  }

  var mainWindow = Zotero.getMainWindow();
  if (mainWindow && mainWindow.LeaderoReact) {
    tryRender();
  } else {
    var attempts = 0;
    var poll = setInterval(function () {
      mainWindow = Zotero.getMainWindow();
      if (mainWindow && mainWindow.LeaderoReact
          && typeof mainWindow.LeaderoReact.renderChatWindow === "function") {
        clearInterval(poll);
        tryRender();
      }
      attempts++;
      if (attempts > 100) clearInterval(poll);
    }, 200);
  }
}

function onUnload() {
  try {
    if (LeaderoReact && typeof LeaderoReact.unmountFromElement === "function") {
      var container = document.getElementById("leadero-pane-chat");
      if (container) LeaderoReact.unmountFromElement(container);
    }
  } catch (e) {}
  LeaderoReact = null;
}

window.addEventListener("load", onLoad, { once: true });
window.addEventListener("unload", onUnload, { once: true });
