// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
/* Golden's Wasteland component-trade pricing engine.
   Shared by the website (window.GWP) and the GitHub bot (require). Pass a DOMParser class to the parse functions. */
(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory();else root.GWP=factory()})(typeof self!=="undefined"?self:this,function(){
"use strict";
/* component code: [subtypeId, display name, ingots per 1 (vanilla assembler)] */
const COMP={SP:["SteelPlate","Steel Plate",{Iron:21}],IP:["InteriorPlate","Interior Plate",{Iron:3}],CC:["Construction","Construction Comp.",{Iron:8}],
MG:["MetalGrid","Metal Grid",{Iron:12,Nickel:5,Cobalt:3}],ST:["SmallTube","Small Steel Tube",{Iron:5}],LT:["LargeTube","Large Steel Tube",{Iron:30}],
MO:["Motor","Motor",{Iron:20,Nickel:5}],CO:["Computer","Computer",{Iron:.5,Silicon:.2}],DI:["Display","Display",{Iron:1,Silicon:5}],
BG:["BulletproofGlass","Bulletproof Glass",{Silicon:15}],GI:["Girder","Girder",{Iron:6}],RE:["Reactor","Reactor Comp.",{Iron:15,Gravel:20,Silver:5}],
TH:["Thrust","Thruster Comp.",{Iron:30,Cobalt:10,Gold:1,Platinum:.4}],PC:["PowerCell","Power Cell",{Iron:10,Nickel:2,Silicon:1}],
DE:["Detector","Detector Comp.",{Iron:5,Nickel:15}],RC:["RadioCommunication","Radio-comm Comp.",{Iron:8,Silicon:1}],
ME:["Medical","Medical Comp.",{Iron:60,Nickel:70,Silver:20}],GG:["GravityGenerator","Gravity Comp.",{Iron:600,Cobalt:220,Silver:5,Gold:10}],
SC:["Superconductor","Superconductor",{Iron:10,Gold:2}],SO:["SolarCell","Solar Cell",{Nickel:3,Silicon:6}],EX:["Explosives","Explosives",{Magnesium:2,Silicon:.5}],
CA:["Canvas","Canvas",{Iron:2,Silicon:35}],ZC:["ZoneChip","Zone Chip",{}]};
const BYID={};for(const k in COMP)BYID[COMP[k][0]]=k;
/* built-in vanilla recipes. key = SubtypeId, or "T:TypeId" when the subtype is empty */
const R={
LargeBlockSmallGenerator:"SP80 CC40 MG4 LT8 RE100 MO6 CO25",SmallBlockSmallGenerator:"SP3 CC10 MG2 LT1 RE3 MO1 CO10",
LargeBlockLargeGenerator:"SP1000 CC70 MG40 LT40 RE2000 MO20 CO75 SC100",SmallBlockLargeGenerator:"SP60 CC9 MG9 LT3 RE95 MO5 CO25 SC25",
LargeBlockBatteryBlock:"SP80 CC30 PC80 CO25",SmallBlockBatteryBlock:"SP25 CC5 PC20 CO2",SmallBlockSmallBatteryBlock:"SP4 CC2 PC2 CO2",
LargeBlockSolarPanel:"SP4 CC14 GI12 CO4 SO32 BG4",SmallBlockSolarPanel:"SP2 CC2 GI4 CO1 SO8 BG1",LargeBlockWindTurbine:"IP40 MO8 CC20 GI24 CO2",
LargeHydrogenEngine:"SP100 CC70 LT12 ST20 MO12 CO4 PC1",SmallHydrogenEngine:"SP30 CC20 LT4 ST6 MO4 CO1 PC1",
"T:OxygenTank":"SP80 LT40 ST60 CO8 CC40",OxygenTankSmall:"SP16 LT8 ST10 CO8 CC10",LargeHydrogenTank:"SP280 LT80 ST60 CO8 CC40",LargeHydrogenTankIndustrial:"SP280 LT80 ST60 CO8 CC40",
SmallHydrogenTank:"SP80 LT40 ST60 CO8 CC40",LargeHydrogenTankSmall:"SP80 LT40 ST60 CO8 CC40",SmallHydrogenTankSmall:"SP3 LT1 ST2 CO4 CC2",
"T:OxygenGenerator":"SP120 CC5 LT2 MO4 CO5",OxygenGeneratorSmall:"SP8 CC8 LT2 MO1 CO3","T:AirVent":"SP45 CC20 MO10 CO5",SmallAirVent:"SP8 CC10 MO2 CO5",
LargeBlockLargeThrust:"SP150 CC100 MG40 LT10 TH960",LargeBlockSmallThrust:"SP25 CC60 MG8 LT8 TH80",SmallBlockLargeThrust:"CC2 MG5 LT5 TH12",SmallBlockSmallThrust:"CC2 MG2 LT1 TH1",
LargeBlockLargeHydrogenThrust:"SP150 CC180 MG250 LT40",LargeBlockSmallHydrogenThrust:"SP25 CC60 MG40 LT8",SmallBlockLargeHydrogenThrust:"SP30 CC30 MG22 LT10",SmallBlockSmallHydrogenThrust:"SP7 CC15 MG4 LT2",
LargeBlockLargeAtmosphericThrust:"SP230 CC60 LT50 MG40 MO1100",LargeBlockSmallAtmosphericThrust:"SP35 CC50 LT8 MG10 MO110",SmallBlockLargeAtmosphericThrust:"SP20 CC30 LT4 MG8 MO90",SmallBlockSmallAtmosphericThrust:"SP3 CC22 LT1 MG1 MO18",
LargeBlockGyro:"SP600 CC40 LT4 MG50 MO4 CO5",SmallBlockGyro:"SP25 CC5 LT1 MO2 CO3",
LargeBlockCockpit:"IP20 CC20 MO2 CO100 DI10",LargeBlockCockpitSeat:"SP30 CC20 MO1 DI8 CO100 BG60",SmallBlockCockpit:"SP10 CC10 MO1 DI5 CO15 BG30",
DBSmallBlockFighterCockpit:"CC20 MO1 SP20 MG10 IP15 DI4 CO20 BG40",CockpitOpen:"IP20 CC20 MO2 CO100 DI4",LargeBlockCockpitIndustrial:"SP32 CC32 MO2 CO100 DI10 BG60",SmallBlockCockpitIndustrial:"SP10 CC20 MG10 MO2 DI6 CO20 BG60",
PassengerSeatLarge:"IP20 CC20",PassengerSeatSmall:"IP4 CC4",LargeBlockRemoteControl:"IP10 CC10 MO1 CO15",SmallBlockRemoteControl:"IP2 CC1 MO1 CO1",
LargeBlockLargeContainer:"IP360 CC80 MG24 ST60 MO20 DI1 CO8",LargeBlockSmallContainer:"IP40 CC40 MG4 ST20 MO4 DI1 CO2",
SmallBlockLargeContainer:"IP75 CC25 CO6 MO8 ST25 DI1",SmallBlockMediumContainer:"IP30 CC10 CO4 MO6 ST10 DI1",SmallBlockSmallContainer:"IP3 CC1 CO1 MO1 DI1",
LargeBlockConveyor:"IP20 CC30 ST20 MO6",SmallBlockConveyor:"IP4 CC4 MO1",ConveyorTube:"IP14 CC20 ST12 MO6",ConveyorTubeCurved:"IP14 CC20 ST12 MO6",
ConveyorTubeSmall:"IP1 MO1 CC1",ConveyorTubeSmallCurved:"IP1 MO1 CC1",ConveyorTubeMedium:"IP10 CC10 ST10 MO2",ConveyorTubeCurvedMedium:"IP10 CC10 ST10 MO2",ConveyorFrameMedium:"IP5 CC12 ST5 MO2",
LargeBlockConveyorSorter:"IP50 CC120 ST50 CO20 MO2",MediumBlockConveyorSorter:"IP5 CC12 ST5 CO5 MO2",SmallBlockConveyorSorter:"IP5 CC12 ST5 CO5 MO2",
Connector:"SP150 CC40 ST12 MO8 CO20",ConnectorMedium:"SP21 CC12 ST6 MO6 CO6",ConnectorSmall:"SP7 CC4 ST2 MO1 CO4",
LargeShipMergeBlock:"SP12 CC15 MO2 LT6 CO2",SmallShipMergeBlock:"SP4 CC5 MO1 ST2 CO1",
LargeRefinery:"SP1200 CC40 LT20 MO16 MG20 CO20","Blast Furnace":"SP120 CC20 MO10 CO10",LargeAssembler:"SP140 CC80 MO20 DI10 MG10 CO160",BasicAssembler:"SP80 CC40 MO10 DI4 CO80",
LargeProductivityModule:"SP100 CC40 ST20 CO60 MO4",LargeEffectivenessModule:"SP100 CC50 ST15 SC20 MO4",LargeEnergyModule:"SP100 CC40 ST15 PC20 MO4",
SurvivalKitLarge:"SP30 CC2 ME3 MO4 DI1 CO5",SurvivalKit:"SP6 CC2 ME3 MO4 DI1 CO5",LargeMedicalRoom:"IP240 CC80 MG60 ST20 LT5 DI10 CO10 ME15",LargeBlockCryoChamber:"IP40 CC20 MO8 DI8 ME3 CO30 BG10",
LargeShipWelder:"SP30 CC20 LT1 MO2 CO2",SmallShipWelder:"SP8 CC6 LT1 MO2 CO2",LargeShipGrinder:"SP20 CC30 LT1 MO4 CO2",SmallShipGrinder:"SP12 CC17 ST4 MO4 CO2",
LargeBlockDrill:"SP300 CC40 LT12 MO5 CO5",SmallBlockDrill:"SP32 CC30 LT4 MO1 CO1",
"T:LargeGatlingTurret":"SP40 CC40 MG15 ST6 MO8 CO10",SmallGatlingTurret:"SP10 CC30 MG5 ST6 MO4 CO10","T:LargeMissileTurret":"SP40 CC50 MG15 LT6 MO16 CO10",SmallMissileTurret:"SP15 CC40 MG5 LT2 MO8 CO10",
LargeInteriorTurret:"IP6 CC20 ST1 MO2 CO5 SP4","T:SmallGatlingGun":"SP4 CC1 MG2 ST6 MO1 CO1","T:SmallMissileLauncher":"SP4 CC2 MG1 LT4 MO1 CO1",LargeMissileLauncher:"SP35 CC8 MG30 LT25 MO6 CO4",
SmallRocketLauncherReload:"ST50 IP50 CC24 LT8 MG10 MO4 CO2 SP8",LargeRailgun:"SP350 CC150 MG150 LT60 PC300 SC150 CO100",SmallRailgun:"SP31 CC20 MG18 LT10 PC6 SC10 CO20",
LargeCalibreTurret:"SP450 CC400 MG50 LT40 MO40 CO100",LargeBlockLargeCalibreGun:"SP250 CC20 MG15 LT40 MO10 CO15",AutoCannonTurret:"SP20 CC40 MG6 LT2 MO4 CO10",SmallBlockAutocannon:"CC2 MG4 ST2 LT2 MO1 CO1",
LargeWarhead:"SP20 GI24 CC12 ST12 CO2 EX6",SmallWarhead:"SP4 GI1 CC1 ST2 CO1 EX2",LargeDecoy:"SP1 CC1 CO1 RC1 GI1",SmallDecoy:"SP1 CC1 CO1 RC1 GI1",
LargeBlockLandingGear:"SP150 CC20 MO6",SmallBlockLandingGear:"SP2 CC5 MO1",LargeBlockMagneticPlate:"SP450 CC60 MO20",SmallBlockMagneticPlate:"SP6 CC15 MO3",
LargeStator:"SP15 CC10 LT4 MO4 CO2",SmallStator:"SP5 CC5 ST1 MO1 CO1",LargeRotor:"SP30 LT6",SmallRotor:"SP12 ST6",
LargeAdvancedStator:"SP15 CC10 LT4 MO4 CO2",SmallAdvancedStator:"SP10 CC6 ST1 MO2 CO2",LargeAdvancedRotor:"SP30 LT10",SmallAdvancedRotor:"SP6 ST4",
LargeHinge:"SP16 CC10 LT4 MO4 CO2",MediumHinge:"SP10 CC8 LT2 MO2 CO2",SmallHinge:"SP6 CC6 LT2 MO2 CO2",LargeHingeHead:"SP12 LT4",MediumHingeHead:"SP6 LT2",SmallHingeHead:"SP4 LT2",
LargePistonBase:"SP15 CC10 LT4 MO4 CO2",LargePistonTop:"SP10 LT8",SmallPistonBase:"SP4 CC4 ST4 MO2 CO1",SmallPistonTop:"SP4 LT2",
LargeBlockRadioAntenna:"SP80 LT40 ST60 CC30 CO8 RC40",SmallBlockRadioAntenna:"SP2 ST1 CC1 CO1 RC4",LargeBlockBeacon:"SP80 CC30 LT20 CO10 RC40",SmallBlockBeacon:"SP2 CC1 ST1 CO1 RC4",
LargeBlockLaserAntenna:"SP50 CC40 MO16 DE30 RC20 SC100 CO50 BG4",SmallBlockLaserAntenna:"SP10 CC10 ST10 MO5 RC5 SC10 CO30 BG2",
LargeOreDetector:"SP50 CC40 MO5 CO25 DE20",SmallBlockOreDetector:"SP3 CC2 MO1 CO1 DE1",LargeBlockSensor:"IP5 CC5 CO6 RC4 DE6 SP2",SmallBlockSensor:"IP5 CC5 CO6 RC4 DE6 SP2",
LargeProgrammableBlock:"SP21 CC4 LT2 MO1 DI1 CO2",SmallProgrammableBlock:"SP2 CC2 LT2 MO1 DI1 CO2",TimerBlockLarge:"IP6 CC30 CO5",TimerBlockSmall:"IP2 CC3 CO1",
LargeProjector:"SP21 CC4 ST2 MO1 CO2",SmallProjector:"SP2 CC2 ST2 MO1 CO2",LargeBlockButtonPanel:"IP10 CC20 CO20",ButtonPanelSmall:"IP2 CC2 CO1",
"T:GravityGenerator":"SP150 GG6 CC60 LT4 MO6 CO40","T:GravityGeneratorSphere":"SP150 GG6 CC60 LT4 MO6 CO40",VirtualMassLarge:"SP90 SC20 CC30 LT9 GG9",VirtualMassSmall:"SP3 SC2 CC2 LT1 GG1",
LargeJumpDrive:"SP60 MG50 GG20 DE20 PC120 SC1000 CO300 CC40",
"T:Door":"IP10 CC40 ST4 MO2 DI1 CO2 SP8","T:AirtightHangarDoor":"SP350 CC40 ST40 MO16 CO2",LargeBlockSlideDoor:"SP20 CC40 ST4 MO4 DI1 CO2 BG15",LargeBlockGate:"SP800 CC100 ST100 MO20 CO10",LargeBlockOffsetDoor:"SP25 CC35 ST4 MO4 DI1 CO2 BG6",SmallDoor:"SP8 CC10 ST4 MO2 DI1 CO2",
LargeBlockCollector:"SP45 CC50 ST12 MO8 DI4 CO10",SmallBlockCollector:"SP35 CC35 ST12 MO8 DI2 CO8",LgParachute:"SP9 CC25 ST5 MO3 CO2 CA2",SmParachute:"SP2 CC2 ST1 MO1 CO1 CA1",
LargeBlockInteriorWall:"IP25 CC10",LargeInteriorPillar:"IP25 CC10 ST4",LargeBlockSafeZoneBlock:"SP800 CC150 GG10 ZC5 MO5 CO120",LargeBlockStoreBlock:"SP30 CC20 MO6 DI4 CO10",ContractBlock:"SP30 CC20 MO6 DI4 CO10"};

const parseR=s=>{const o={};for(const t of s.split(" ")){const m=t.match(/^([A-Z]+)(\d+)$/);if(m&&COMP[m[1]]){const id=COMP[m[1]][0];o[id]=(o[id]||0)+ +m[2]}}return o};

/* keyword fallbacks (estimates) by grid size [large, small] */
const KW=[[/Window/i,"GI8 BG12","GI1 BG2"],[/LCD|TextPanel/i,"IP1 CC6 CO6 DI10","IP1 CC4 CO4 DI3"],[/Light|Lamp/i,"IP1 CC3","CC1"],
[/Catwalk|Railing/i,"CC16 GI4 ST20","CC2 ST2"],[/Stair|Ramp|Passage/i,"IP40 CC20 ST20","IP4 CC2"],[/Wheel/i,"SP16 CC30 LT4","SP2 CC5 LT1"],
[/Suspension/i,"SP25 CC15 LT6 ST12 MO6","SP8 CC7 ST2 MO1"],[/Conveyor/i,"IP14 CC20 ST12 MO6","IP1 CC1 MO1"],
[/Seat|Couch|Bed|Desk|Table|Shower|Toilet|Kitchen|Locker|Bench|Sofa|Chair/i,"IP20 CC20","IP4 CC4"],[/Beam|Frame|Girder|Truss/i,"CC6 GI6","CC1 GI1"],[/Heat ?Vent/i,"SP25 CC20 LT10 MO5","SP2 CC1 LT1 MO1"]];


const kids=(el,tag)=>{const out=[];if(!el)return out;for(let n=el.firstChild;n;n=n.nextSibling)if(n.nodeType===1&&(!tag||n.nodeName===tag))out.push(n);return out};
const kid=(el,tag)=>kids(el,tag)[0];
const txt=el=>el?String(el.textContent||"").trim():"";
const emptySrc=()=>({recipes:{},names:{},compNames:{}});

function compName(id,srcs){for(const s of srcs||[])if(s&&s.compNames&&s.compNames[id])return s.compNames[id];
 return BYID[id]?COMP[BYID[id]][1]:String(id).replace(/([a-z])([A-Z])/g,"$1 $2")}

/* "Type/Subtype = SteelPlate:25 MetalGrid:10" per line */
function customMap(text){const o={};for(const line of String(text||"").split("\n")){const m=line.match(/^\s*([^=]+?)\s*=\s*(.+)$/);if(!m)continue;const c={};
 for(const t of m[2].matchAll(/([A-Za-z_][\w]*)\s*[:x\u00d7]\s*([\d.]+)/g))c[t[1]]=(c[t[1]]||0)+ +t[2];if(Object.keys(c).length)o[m[1].replace("MyObjectBuilder_","")]=c}return o}

/* srcs: recipe sources in priority order, each {recipes:{"Type/Subtype":{comp:n}}} */
function lookup(type,sub,size,srcs,custom){
 const key=type+"/"+sub;
 if(custom&&custom[key])return[custom[key],"custom"];
 for(const s of srcs||[])if(s&&s.recipes&&s.recipes[key])return[s.recipes[key],"exact"];
 if(sub&&R[sub])return[parseR(R[sub]),"built"];
 if(!sub&&R["T:"+type])return[parseR(R["T:"+type]),"built"];
 const L=size==="Large";
 if(/Armor/i.test(sub)&&type==="CubeBlock"){
  const heavy=/Heavy/i.test(sub);let f=1;
  if(/InvCorner/i.test(sub))f=.85;else if(/Corner/i.test(sub))f=.2;else if(/HalfSlope|Half/i.test(sub))f=.5;else if(/Slope/i.test(sub))f=.55;else if(/Panel/i.test(sub))f=.2;
  const o={};if(L){o.SteelPlate=Math.max(1,Math.ceil((heavy?150:25)*f));if(heavy)o.MetalGrid=Math.max(1,Math.ceil(50*f))}else{o.SteelPlate=Math.max(1,Math.ceil((heavy?5:1)*f));if(heavy)o.MetalGrid=Math.max(1,Math.ceil(2*f))}
  return[o,"est"]}
 for(const [re,l,s] of KW)if(re.test(sub||type))return[parseR(L?l:s),"est"];
 return[null,"unk"]}

function parseXml(xml,DP){let err=null;let doc;
 try{doc=new DP({onError:(lvl,msg)=>{if(lvl!=="warning"&&lvl!=="warn")err=msg},errorHandler:{warning(){},error(m){err=m},fatalError(m){err=m}}}).parseFromString(xml,"text/xml")}catch(e){err=e.message}
 if(!doc||err||doc.getElementsByTagName("parsererror").length)return null;return doc}

/* bp.sbc text -> {name, grids, large, small, counts:{key:{type,sub,size,count}}} or {error} */
function parseBlueprint(xml,DP){
 const doc=parseXml(xml,DP);if(!doc)return{error:"That file isn't valid blueprint XML."};
 const grids=Array.from(doc.getElementsByTagName("CubeGrid"));
 if(!grids.length)return{error:"No grids found. Make sure it's a bp.sbc blueprint file."};
 const sb=doc.getElementsByTagName("ShipBlueprint")[0];const idEl=sb&&kid(sb,"Id");
 const name=(idEl&&(idEl.getAttribute("Subtype")||txt(kid(idEl,"SubtypeId"))))||txt(doc.getElementsByTagName("DisplayName")[0])||"Blueprint";
 const counts={};let total=0,large=0,small=0;
 for(const g of grids){const size=txt(kid(g,"GridSizeEnum"))||"Large";size==="Small"?small++:large++;
  for(const b of kids(kid(g,"CubeBlocks"))){const t=(b.getAttribute("xsi:type")||"MyObjectBuilder_CubeBlock").replace("MyObjectBuilder_","");
   const s=txt(kid(b,"SubtypeName"));const key=t+"/"+s+"|"+size;
   if(!counts[key])counts[key]={type:t,sub:s,size,count:0};counts[key].count++;total++}}
 return{name:String(name).trim(),grids:grids.length,large,small,total,counts}}

/* parsed blueprint + config + recipe sources -> full quote */
function quote(bp,cfg,srcs){
 const custom=customMap(cfg.customText);const blocks={};let est=0,unk=0;const base={};
 for(const [key,c] of Object.entries(bp.counts)){const [comps,how]=lookup(c.type,c.sub,c.size,srcs,custom);blocks[key]={...c,comps,how};
  if(how==="est")est+=c.count;if(how==="unk")unk+=c.count;
  if(comps)for(const [id,n] of Object.entries(comps))base[id]=(base[id]||0)+n*c.count}
 const cm=cfg.compMult||{};
 const rows=Object.entries(base).map(([id,n])=>{let need=n*cfg.multiplier/100*(cm[id]||1);need=cfg.roundUp?Math.ceil(need-1e-9):Math.round(need*10)/10;return{id,base:n,need}}).sort((a,b)=>b.need-a.need);
 const ingots={};let modC=0;
 for(const r of rows){const c=BYID[r.id]&&COMP[BYID[r.id]][2];if(c)for(const [m,v] of Object.entries(c))ingots[m]=(ingots[m]||0)+v*r.need/(cfg.asmEff||1);else modC++}
 const banned=Object.values(blocks).filter(b=>(cfg.banned||[]).includes(b.sub)||(cfg.banned||[]).includes(b.type)).map(b=>b.sub||b.type);
 const tooSmall=!!(cfg.minBlocks&&bp.total<cfg.minBlocks);
 return{name:bp.name,total:bp.total,grids:bp.grids,large:bp.large,small:bp.small,blocks,est,unk,rows,ingots,modC,banned,tooSmall,
  parts:rows.reduce((a,r)=>a+r.need,0),fee:[cfg.feeItem,cfg.feeAmount],multiplier:cfg.multiplier}}

/* CubeBlocks / mod .sbc text -> adds recipes into target {recipes,names,compNames}; returns count */
function readDefs(xml,DP,label,target){const doc=parseXml(xml,DP);if(!doc)return 0;let n=0;
 for(const d of Array.from(doc.getElementsByTagName("Definition"))){const idEl=kid(d,"Id");if(!idEl)continue;
  let t=idEl.getAttribute("Type")||txt(kid(idEl,"TypeId"));let st=idEl.getAttribute("Subtype")||txt(kid(idEl,"SubtypeId"));t=String(t).replace("MyObjectBuilder_","").trim();st=String(st||"").trim();
  const dn=txt(kid(d,"DisplayName"));
  if(t==="Component"){if(dn&&!/^DisplayName_/.test(dn))target.compNames[st]=dn;continue}
  const comps=kid(d,"Components");if(!comps)continue;
  const o={};for(const c of kids(comps,"Component")){const id=c.getAttribute("Subtype");if(id)o[id]=(o[id]||0)+(+c.getAttribute("Count")||0)}
  if(Object.keys(o).length){const key=t+"/"+st;target.recipes[key]=o;if(dn&&!/^DisplayName_/.test(dn))target.names[key]=dn+(label?" ("+label+")":"");n++}}
 return n}

/* Sandbox_config.sbc -> {mods:[{id,name}], asmEff} */
function readWorldConfig(xml,DP){const doc=parseXml(xml,DP);if(!doc)return null;
 const mods=Array.from(doc.getElementsByTagName("ModItem")).map(it=>({id:txt(kid(it,"PublishedFileId")),name:it.getAttribute("FriendlyName")||txt(kid(it,"Name")),service:txt(kid(it,"PublishedServiceName"))||"Steam"})).filter(m=>m.id);
 const eff=txt(doc.getElementsByTagName("AssemblerEfficiencyMultiplier")[0]);
 return{mods,asmEff:eff?+eff:null,session:txt(doc.getElementsByTagName("SessionName")[0])}}

/* Discord-ready text for a quote */
function billText(q,meta,srcs){const lines=q.rows.map(r=>`- ${compName(r.id,srcs)} \u00d7 ${r.need.toLocaleString("en-US")}`);
 lines.push(`- ${q.fee[0]} \u00d7 ${Number(q.fee[1]).toLocaleString("en-US")} (fee)`);
 return lines.join("\n")}

/* request codes: GWCT:<base64 json> (works in browser and Node) */
const b64e=s=>typeof Buffer!=="undefined"?Buffer.from(s,"utf8").toString("base64"):btoa(unescape(encodeURIComponent(s)));
const b64d=s=>typeof Buffer!=="undefined"?Buffer.from(s,"base64").toString("utf8"):decodeURIComponent(escape(atob(s)));
const encCode=o=>b64e(JSON.stringify(o));
const decCode=t=>{const m=String(t).match(/GWCT:([A-Za-z0-9+/=]+)/);if(!m)return null;try{return JSON.parse(b64d(m[1]))}catch(e){return null}};

/* workshop / mod.io link -> {kind:"steam",id} | {kind:"modio",game,slug} | null */
function parseLink(s){s=String(s||"").trim();let m;
 if((m=s.match(/steamcommunity\.com\/(?:sharedfiles|workshop)\/filedetails\/?\?(?:.*&)?id=(\d+)/i))||(m=s.match(/^(\d{6,})$/)))return{kind:"steam",id:m[1]};
 if((m=s.match(/mod\.io\/g\/([\w-]+)\/m\/([\w-]+)/i)))return{kind:"modio",game:m[1],slug:m[2]};
 return null}

return{COMP,BYID,R,KW,parseR,compName,customMap,lookup,parseBlueprint,quote,readDefs,readWorldConfig,billText,encCode,decCode,parseLink,emptySrc};
});
