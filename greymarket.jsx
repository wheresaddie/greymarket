import { useState, useEffect, useRef, useCallback } from "react";

// ─── PALETTE ──────────────────────────────────────────────────────────────────
const BG = "#0a0908";
const DIM = "#1c1917";
const PAPER = "#f0ece3";
const GREY = "#3a3530";
const MID = "#5a5550";
const FAINT = "#2a2520";

const OC = {
  DELIVERED:  "#39d98a",
  SEIZED:     "#ff4444",
  "IN TRANSIT":"#f0a500",
  LOST:       "#666055",
};
const OS = { DELIVERED:"✓", SEIZED:"✗", "IN TRANSIT":"⟳", LOST:"?" };

// ─── GEOGRAPHY: real-ish coords mapped to SVG space ──────────────────────────
// SVG canvas 900×440, crude Mercator-ish
const GEO = {
  "Guangzhou":  [710, 195],
  "Shenzhen":   [715, 205],
  "Fujian":     [725, 185],
  "Shanghai":   [730, 175],
  "Hong Kong":  [718, 210],
  "Los Angeles":[85,  200],
  "Newark":     [220, 170],
  "Chicago":    [185, 175],
  "New York":   [225, 165],
  "Unknown":    [460, 250],
  "CBP":        [200, 195],
  "DELIVERED":  [155, 215],
  "SEIZED":     [200, 195],
  "IN TRANSIT": [460, 140],
  "LOST":       [460, 250],
};

const RECEIPTS = [
  {
    id:"GM-0041", date:"2026-03-10", day:41,
    brand:"BALENCIAGA", item:"Triple S Sneaker", variant:"Dirty White / sz EU42",
    platform:"DHgate", seller:"hao_sport_shoes",
    sellerOrigin:"Guangzhou, CN", originKey:"Guangzhou",
    acquisitionPrice:47, retailPrice:495,
    tracking:"YT2291038471CN",
    legalCode:"15 U.S.C. § 1124",
    portOfEntry:"Los Angeles, CA", portKey:"Los Angeles",
    outcome:"DELIVERED",
    outcomeNote:"Cleared customs. Arrived day 18.",
    txHash:"0x4a1f2b3c...8b2ce019", block:"#19,847,221",
    ipfs:"QmX9k2Pv7rN3wL8mT4qY6zA1bC5dE0fG2hI3jK4nM5oP6",
    minted:"2026-03-10 04:18:01 UTC", network:"Base Mainnet",
    declaredAs:"Sporting goods / gift",
    riskScore:22, detectionOdds:"1 in 800", route:"ePacket / standard",
    agentXP:120,
    hops:["Guangzhou","Hong Kong","Los Angeles","DELIVERED"],
  },
  {
    id:"GM-0038", date:"2026-03-07", day:38,
    brand:"HERMÈS", item:"Birkin 25", variant:"Togo Leather · Gold Hardware",
    platform:"Yupoo", seller:"sp_luxury_rep",
    sellerOrigin:"Shenzhen, CN", originKey:"Shenzhen",
    acquisitionPrice:89, retailPrice:10000,
    tracking:"YT8812047993CN",
    legalCode:"15 U.S.C. § 1124",
    portOfEntry:"Newark, NJ", portKey:"Newark",
    outcome:"SEIZED",
    outcomeNote:"Detained by CBP. Port of Newark, NJ.",
    txHash:"0x7d3e9f1a...c19a4082", block:"#19,831,004",
    ipfs:"QmT4hW8nKpY2vBqX6mR1sNuFjE9cD5oGiA3lZ7yUwMxHk",
    minted:"2026-03-07 04:09:44 UTC", network:"Base Mainnet",
    declaredAs:"Handbag / personal use",
    riskScore:91, detectionOdds:"1 in 9", route:"DHL Express",
    agentXP:0,
    hops:["Shenzhen","Shanghai","Newark","SEIZED"],
  },
  {
    id:"GM-0040", date:"2026-03-09", day:40,
    brand:"LOUIS VUITTON", item:"Neverfull MM", variant:"Damier Ebène Canvas",
    platform:"Taobao", seller:"fujian_bags_official",
    sellerOrigin:"Fujian, CN", originKey:"Fujian",
    acquisitionPrice:62, retailPrice:1470,
    tracking:"YT3301928847CN",
    legalCode:"15 U.S.C. § 1124",
    portOfEntry:"Chicago, IL", portKey:"Chicago",
    outcome:"IN TRANSIT",
    outcomeNote:"Last scan: Shanghai Hub. Day 1.",
    txHash:"0x2b8cf04a...f047d193", block:"#19,844,882",
    ipfs:"QmN6jS3oLwA4tCmP8eR2vXuBkD7hE5iGnZ9qF1yKwMxTr",
    minted:"2026-03-09 04:13:12 UTC", network:"Base Mainnet",
    declaredAs:"Textile / fabric sample",
    riskScore:58, detectionOdds:"1 in 41", route:"China Post / tracked",
    agentXP:60,
    hops:["Fujian","Shanghai","IN TRANSIT"],
  },
  {
    id:"GM-0019", date:"2026-02-14", day:19,
    brand:"CHANEL", item:"No.5 Eau de Parfum", variant:"100ml · replica bottle",
    platform:"DHgate", seller:"perfume_cn_official",
    sellerOrigin:"Shanghai, CN", originKey:"Shanghai",
    acquisitionPrice:18, retailPrice:170,
    tracking:"YT1100293847CN",
    legalCode:"15 U.S.C. § 1124",
    portOfEntry:"Unknown", portKey:"Unknown",
    outcome:"LOST",
    outcomeNote:"No tracking update in 22 days.",
    txHash:"0x9e4d3b81...7f2a0c56", block:"#19,731,447",
    ipfs:"QmR7kQ2mJwB5uDnP3eT8vYsCgF6hA4iLxZ1oN9pK0yVwXm",
    minted:"2026-02-14 04:07:31 UTC", network:"Base Mainnet",
    declaredAs:"Cosmetics / gift",
    riskScore:44, detectionOdds:"1 in 130", route:"ePacket / standard",
    agentXP:30,
    hops:["Shanghai","LOST"],
  },
];

const ARCHIVE = {
  total:41, delivered:23, seized:11, transit:5, lost:2,
  totalSpent:1847, totalRetail:284300,
  longestStreak:7, currentStreak:3,
  agentLevel:4, agentXP:3420, xpToNext:5000,
  beatRate:56, cbpWinRate:27,
};

// ─── ANIMATED TRACE PARTICLE ──────────────────────────────────────────────────
function useTick(fps = 30) {
  const [t, setT] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setT(n => n + 1), 1000 / fps);
    return () => clearInterval(id);
  }, [fps]);
  return t;
}

// ─── WORLD MAP CONSTELLATION ──────────────────────────────────────────────────
function WorldMap({ active, onSelect }) {
  const tick = useTick(20);
  const W = 900, H = 340;

  // build all unique nodes
  const allNodes = {};
  RECEIPTS.forEach(r => {
    r.hops.forEach(h => {
      if (!allNodes[h]) allNodes[h] = GEO[h] || [450, 220];
    });
  });

  // ocean / continent outlines (very simplified)
  const continentPaths = [
    // North America rough
    "M 60,120 L 80,110 L 120,115 L 160,130 L 200,155 L 210,190 L 200,220 L 180,240 L 160,235 L 140,220 L 110,200 L 80,180 L 60,155 Z",
    // Europe rough
    "M 390,100 L 430,95 L 460,100 L 470,120 L 450,135 L 420,130 L 400,120 Z",
    // Asia rough
    "M 550,80 L 650,70 L 760,90 L 780,140 L 750,170 L 700,180 L 650,170 L 600,160 L 560,140 L 540,120 Z",
    // Africa rough
    "M 440,150 L 480,145 L 500,165 L 495,210 L 470,230 L 445,220 L 430,195 L 435,165 Z",
  ];

  // animate particles along each active route
  const getParticle = (r, hopIdx) => {
    const h1 = r.hops[hopIdx], h2 = r.hops[hopIdx + 1];
    if (!h1 || !h2) return null;
    const [x1, y1] = GEO[h1] || [450,220];
    const [x2, y2] = GEO[h2] || [450,220];
    const speed = r.outcome === "SEIZED" ? 0.3 : r.outcome === "IN TRANSIT" ? 0.6 : 0.8;
    const period = 120 / speed;
    const offset = (r.day * 17 + hopIdx * 31) % period;
    const t2 = ((tick + offset) % period) / period;
    const px = x1 + (x2 - x1) * t2;
    const py = y1 + (y2 - y1) * t2;
    return { px, py };
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{
      width:"100%", height:"auto", display:"block",
      background: BG,
      borderBottom:`1px solid ${GREY}`,
    }}>
      <defs>
        <radialGradient id="glow-green" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#39d98a" stopOpacity="0.25"/>
          <stop offset="100%" stopColor="#39d98a" stopOpacity="0"/>
        </radialGradient>
        <radialGradient id="glow-red" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ff4444" stopOpacity="0.2"/>
          <stop offset="100%" stopColor="#ff4444" stopOpacity="0"/>
        </radialGradient>
        <filter id="blur-sm">
          <feGaussianBlur stdDeviation="1.5"/>
        </filter>
        <filter id="blur-md">
          <feGaussianBlur stdDeviation="3"/>
        </filter>
      </defs>

      {/* grid */}
      {Array.from({length:18},(_,i)=>(
        <line key={`v${i}`} x1={i*50} y1={0} x2={i*50} y2={H} stroke={FAINT} strokeWidth={0.4}/>
      ))}
      {Array.from({length:9},(_,i)=>(
        <line key={`h${i}`} x1={0} y1={i*40} x2={W} y2={i*40} stroke={FAINT} strokeWidth={0.4}/>
      ))}

      {/* continent fills */}
      {continentPaths.map((d,i)=>(
        <path key={i} d={d} fill={FAINT} stroke={GREY} strokeWidth={0.5} opacity={0.7}/>
      ))}

      {/* equator / dateline */}
      <line x1={0} y1={200} x2={W} y2={200} stroke={GREY} strokeWidth={0.5} strokeDasharray="4 8" opacity={0.4}/>
      <line x1={W/2} y1={0} x2={W/2} y2={H} stroke={GREY} strokeWidth={0.5} strokeDasharray="4 8" opacity={0.25}/>
      <text x={W/2+4} y={10} fontSize={7} fontFamily="monospace" fill={GREY} opacity={0.5}>180°</text>
      <text x={4} y={204} fontSize={7} fontFamily="monospace" fill={GREY} opacity={0.5}>EQ</text>

      {/* route lines */}
      {RECEIPTS.map((r, ri) => {
        const color = OC[r.outcome];
        const isActive = active === null || active === ri;
        return r.hops.map((h, i) => {
          if (i === r.hops.length - 1) return null;
          const [x1, y1] = GEO[h] || [450,220];
          const [x2, y2] = GEO[r.hops[i+1]] || [450,220];
          // great-circle-ish arc via control point
          const mx = (x1+x2)/2, my = (y1+y2)/2 - 30 - Math.abs(x2-x1)*0.08;
          return (
            <g key={`${ri}-${i}`} opacity={isActive ? 1 : 0.1}>
              {/* glow */}
              <path d={`M${x1},${y1} Q${mx},${my} ${x2},${y2}`}
                fill="none" stroke={color} strokeWidth={4} opacity={0.06} filter="url(#blur-md)"/>
              {/* main line */}
              <path d={`M${x1},${y1} Q${mx},${my} ${x2},${y2}`}
                fill="none" stroke={color} strokeWidth={0.8}
                strokeDasharray={r.outcome==="IN TRANSIT"?"6 4": r.outcome==="LOST"?"3 6":"none"}
                opacity={0.7}/>
            </g>
          );
        });
      })}

      {/* animated particles */}
      {RECEIPTS.map((r, ri) => {
        const isActive = active === null || active === ri;
        if (!isActive) return null;
        return r.hops.map((h, i) => {
          if (i === r.hops.length - 1) return null;
          const p = getParticle(r, i);
          if (!p) return null;
          const color = OC[r.outcome];
          return (
            <g key={`p${ri}-${i}`}>
              <circle cx={p.px} cy={p.py} r={5} fill={color} opacity={0.15} filter="url(#blur-sm)"/>
              <circle cx={p.px} cy={p.py} r={2} fill={color} opacity={0.9}/>
            </g>
          );
        });
      })}

      {/* nodes */}
      {Object.entries(allNodes).map(([name, [x,y]]) => {
        // find which receipts touch this node
        const touching = RECEIPTS.filter(r => r.hops.includes(name));
        const isOutcome = ["DELIVERED","SEIZED","IN TRANSIT","LOST"].includes(name);
        const isOrigin = RECEIPTS.some(r => r.originKey === name);
        const color = isOutcome ? OC[name] : isOrigin ? PAPER : MID;
        const r = isOutcome ? 6 : isOrigin ? 4 : 3;
        const isHovered = touching.some((_,i)=> active === RECEIPTS.indexOf(touching[0]));

        return (
          <g key={name}>
            {/* pulse ring for outcomes */}
            {isOutcome && (
              <circle cx={x} cy={y} r={r + 4 + (tick%30)*0.3} fill="none"
                stroke={color} strokeWidth={0.5} opacity={0.2 - (tick%30)*0.006}/>
            )}
            {/* glow */}
            <circle cx={x} cy={y} r={r+6} fill={color} opacity={0.08} filter="url(#blur-sm)"/>
            {/* node */}
            <circle cx={x} cy={y} r={r} fill={BG} stroke={color} strokeWidth={isOutcome?1.2:0.8}/>
            <circle cx={x} cy={y} r={r-1.5} fill={color} opacity={isOutcome?0.8:0.5}/>
            {/* label */}
            <text x={x} y={y-r-4} textAnchor="middle" fontSize={isOutcome?7:6.5}
              fontFamily="monospace" fill={color} opacity={0.9} letterSpacing="0.05em">
              {name}
            </text>
          </g>
        );
      })}

      {/* GM Bot origin marker */}
      {(() => {
        const [x,y] = [48, 280];
        return (
          <g>
            <rect x={x-20} y={y-8} width={40} height={16} fill={BG} stroke={PAPER} strokeWidth={0.8} opacity={0.9}/>
            <text x={x} y={y+4} textAnchor="middle" fontSize={6.5} fontFamily="monospace" fill={PAPER} letterSpacing="0.1em">GM BOT</text>
            {/* lines from GM Bot to each origin */}
            {RECEIPTS.map((r,i)=>{
              const [ox,oy] = GEO[r.originKey]||[710,200];
              const isActive2 = active===null||active===i;
              return (
                <line key={i} x1={x+20} y1={y} x2={ox} y2={oy}
                  stroke={OC[r.outcome]} strokeWidth={0.5} strokeDasharray="2 6"
                  opacity={isActive2?0.4:0.05}/>
              );
            })}
          </g>
        );
      })()}

      {/* receipt clickable hit areas */}
      {RECEIPTS.map((r,ri)=>{
        const [ox,oy] = GEO[r.originKey]||[710,200];
        return (
          <circle key={ri} cx={ox} cy={oy} r={16} fill="transparent"
            style={{cursor:"pointer"}} onClick={()=>onSelect(active===ri?null:ri)}/>
        );
      })}

      {/* legend */}
      <g transform={`translate(${W-130}, 12)`}>
        {Object.entries(OC).map(([status, color], i) => (
          <g key={i} transform={`translate(0,${i*16})`}>
            <circle cx={5} cy={5} r={3} fill={color} opacity={0.8}/>
            <text x={13} y={9} fontSize={6.5} fontFamily="monospace" fill={color} opacity={0.8}>{status}</text>
          </g>
        ))}
        <text x={0} y={80} fontSize={5.5} fontFamily="monospace" fill={GREY}>CLICK NODE TO FILTER</text>
      </g>

      {/* coordinates display */}
      <text x={8} y={H-6} fontSize={6} fontFamily="monospace" fill={GREY} letterSpacing="0.1em">
        GREYMARKET · ACQUISITION TRACE · {RECEIPTS.length} ACTIVE ROUTES
      </text>
    </svg>
  );
}

// ─── ONCHAIN CARD (the 0xfff-inspired SVG receipt artifact) ──────────────────
function OnchainCard({ receipt }) {
  const tick = useTick(15);
  const W = 320, H = 320;
  const color = OC[receipt.outcome];
  const riskAngle = (receipt.riskScore / 100) * Math.PI * 1.5 - Math.PI * 0.75;

  // generate trace marks based on hops
  const traces = receipt.hops.map((h, i) => {
    const [x, y] = GEO[h] || [160, 160];
    // normalize to card space
    const nx = ((x / 900) * W * 1.4) - 40;
    const ny = ((y / 340) * H * 1.4) - 50;
    return { x: Math.max(20, Math.min(W-20, nx)), y: Math.max(20, Math.min(H-20, ny)), label: h };
  });

  // pulse on delivery/seized
  const pulseR = 8 + Math.sin(tick * 0.2) * 3;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width:"100%", height:"auto", display:"block" }}>
      <defs>
        <radialGradient id={`card-bg-${receipt.id}`} cx="50%" cy="50%" r="70%">
          <stop offset="0%" stopColor="#12100e"/>
          <stop offset="100%" stopColor={BG}/>
        </radialGradient>
        <filter id={`card-glow-${receipt.id}`}>
          <feGaussianBlur stdDeviation="2.5" result="blur"/>
          <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
      </defs>

      {/* background */}
      <rect width={W} height={H} fill={`url(#card-bg-${receipt.id})`}/>

      {/* grid */}
      {Array.from({length:9},(_,i)=>(
        <line key={`v${i}`} x1={i*40} y1={0} x2={i*40} y2={H} stroke={FAINT} strokeWidth={0.5}/>
      ))}
      {Array.from({length:9},(_,i)=>(
        <line key={`h${i}`} x1={0} y1={i*40} x2={W} y2={i*40} stroke={FAINT} strokeWidth={0.5}/>
      ))}

      {/* border */}
      <rect x={1} y={1} width={W-2} height={H-2} fill="none" stroke={GREY} strokeWidth={0.8}/>
      <rect x={4} y={4} width={W-8} height={H-8} fill="none" stroke={FAINT} strokeWidth={0.5}/>

      {/* trace lines between hops */}
      {traces.map((t, i) => {
        if (i === 0) return null;
        const prev = traces[i-1];
        const isLast = i === traces.length - 1;
        // accumulating traces intensify like 0xfff
        return (
          <g key={i}>
            <line x1={prev.x} y1={prev.y} x2={t.x} y2={t.y}
              stroke={color} strokeWidth={isLast?1.5:0.8+(i*0.3)}
              strokeDasharray={isLast && receipt.outcome==="IN TRANSIT"?"6 3":"none"}
              opacity={0.15 + i*0.12} filter={`url(#card-glow-${receipt.id})`}/>
            <line x1={prev.x} y1={prev.y} x2={t.x} y2={t.y}
              stroke={color} strokeWidth={0.5}
              opacity={0.5 + i*0.1}/>
          </g>
        );
      })}

      {/* hop nodes */}
      {traces.map((t, i) => {
        const isLast = i === traces.length - 1;
        const r = isLast ? pulseR : 3 + i;
        return (
          <g key={i}>
            {isLast && (
              <circle cx={t.x} cy={t.y} r={r+8} fill={color} opacity={0.06}/>
            )}
            <circle cx={t.x} cy={t.y} r={r} fill={BG} stroke={color}
              strokeWidth={isLast?1.2:0.8} opacity={isLast?1:0.7}/>
            <circle cx={t.x} cy={t.y} r={r-1.5} fill={color}
              opacity={isLast?0.9:0.4}/>
            <text x={t.x} y={t.y-r-4} textAnchor="middle" fontSize={6}
              fontFamily="monospace" fill={color} opacity={isLast?1:0.6}>
              {t.label}
            </text>
          </g>
        );
      })}

      {/* risk arc */}
      {(() => {
        const cx=W-50, cy=H-50, rad=28;
        const startAngle = -Math.PI*1.1, endAngle = startAngle + (receipt.riskScore/100)*Math.PI*2.2;
        const x1=cx+rad*Math.cos(startAngle), y1=cy+rad*Math.sin(startAngle);
        const x2=cx+rad*Math.cos(endAngle), y2=cy+rad*Math.sin(endAngle);
        const large = receipt.riskScore > 50 ? 1 : 0;
        const trackX2=cx+rad*Math.cos(startAngle+Math.PI*2.2);
        const trackY2=cy+rad*Math.sin(startAngle+Math.PI*2.2);
        return (
          <g>
            <path d={`M${x1},${y1} A${rad},${rad} 0 1 1 ${trackX2},${trackY2}`}
              fill="none" stroke={FAINT} strokeWidth={2}/>
            <path d={`M${x1},${y1} A${rad},${rad} 0 ${large} 1 ${x2},${y2}`}
              fill="none" stroke={color} strokeWidth={2} opacity={0.8}/>
            <text x={cx} y={cy+3} textAnchor="middle" fontSize={10} fontFamily="monospace" fill={color} fontWeight="bold">
              {receipt.riskScore}
            </text>
            <text x={cx} y={cy+14} textAnchor="middle" fontSize={5.5} fontFamily="monospace" fill={MID} letterSpacing="0.1em">
              RISK
            </text>
          </g>
        );
      })()}

      {/* header text */}
      <text x={12} y={20} fontSize={7} fontFamily="monospace" fill={MID} letterSpacing="0.15em">{receipt.id}</text>
      <text x={W-12} y={20} textAnchor="end" fontSize={7} fontFamily="monospace" fill={MID}>{receipt.date}</text>

      {/* brand */}
      <text x={12} y={48} fontSize={11} fontFamily="monospace" fill={PAPER} letterSpacing="0.08em" fontWeight="bold">{receipt.brand}</text>
      <text x={12} y={62} fontSize={7.5} fontFamily="monospace" fill={MID}>{receipt.item}</text>

      {/* price */}
      <text x={12} y={H-52} fontSize={7} fontFamily="monospace" fill={MID} textDecoration="line-through">${receipt.retailPrice.toLocaleString()}</text>
      <text x={12} y={H-38} fontSize={16} fontFamily="monospace" fill="#f0a500" fontWeight="300">${receipt.acquisitionPrice}</text>

      {/* outcome */}
      <text x={W/2} y={H-18} textAnchor="middle" fontSize={8} fontFamily="monospace" fill={color} letterSpacing="0.2em">
        {OS[receipt.outcome]} {receipt.outcome}
      </text>

      {/* tx hash truncated */}
      <text x={12} y={H-6} fontSize={5.5} fontFamily="monospace" fill={GREY} letterSpacing="0.05em">{receipt.txHash}</text>

      {/* corner brackets */}
      {[[0,0],[W,0],[0,H],[W,H]].map(([cx2,cy2],i)=>{
        const sx = cx2===0?1:-1, sy=cy2===0?1:-1;
        return (
          <g key={i}>
            <line x1={cx2} y1={cy2+sy*10} x2={cx2} y2={cy2} stroke={color} strokeWidth={1} opacity={0.5}/>
            <line x1={cx2} y1={cy2} x2={cx2+sx*10} y2={cy2} stroke={color} strokeWidth={1} opacity={0.5}/>
          </g>
        );
      })}
    </svg>
  );
}

// ─── SCAN LINE OVERLAY ────────────────────────────────────────────────────────
function Scanlines() {
  return (
    <div style={{
      position:"fixed", inset:0, pointerEvents:"none", zIndex:9999,
      backgroundImage:"repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0,0,0,0.04) 2px, rgba(0,0,0,0.04) 4px)",
    }}/>
  );
}

// ─── TERMINAL LOG ─────────────────────────────────────────────────────────────
function TerminalLog() {
  const tick = useTick(1);
  const lines = [
    { t:"04:17:33", msg:"SCRAPE DHgate query='balenciaga sneaker' results=847 filter=highest_reviewed" },
    { t:"04:17:44", msg:"SELECT hao_sport_shoes $47.00 risk=22 route=ePacket" },
    { t:"04:18:01", msg:"PURCHASE CONFIRMED tracking=YT2291038471CN" },
    { t:"04:18:02", msg:"RECEIPT MINTED block=#19,847,221 ipfs=QmX9k2..." },
    { t:"04:18:03", msg:"GM-0041 status=IN_TRANSIT day=1" },
    { t:"17:44:02", msg:"STATUS_UPDATE GM-0038 SEIZED CBP Newark port_seizure=TRUE" },
    { t:"17:44:03", msg:"ENFORCEMENT_RECORD written onchain outcome=SEIZED" },
    { t:"00:00:01", msg:"DAY RESET acquisition_cycle=42 initiated" },
    { t:"00:00:01", msg:"SCRAPE INITIATED platforms=[DHgate,Taobao,Yupoo]" },
  ];
  const cursor = tick % 2 === 0 ? "█" : " ";

  return (
    <div style={{
      background:BG, border:`1px solid ${GREY}`,
      fontFamily:"monospace", fontSize:10, lineHeight:1.9,
      padding:"12px 16px", overflowX:"hidden",
    }}>
      <div style={{ color:MID, marginBottom:8, letterSpacing:"0.15em", fontSize:8 }}>
        ── AGENT LOG · 2026-03-10 ─────────────────────────────────
      </div>
      {lines.map((l, i) => (
        <div key={i} style={{ display:"flex", gap:16 }}>
          <span style={{ color:GREY, minWidth:52 }}>{l.t}</span>
          <span style={{ color: l.msg.includes("SEIZED")?"#ff4444": l.msg.includes("MINTED")||l.msg.includes("CONFIRMED")?"#39d98a": l.msg.includes("SELECT")||l.msg.includes("SCRAPE")?"#f0a500": MID }}>
            {l.msg}
          </span>
        </div>
      ))}
      <div style={{ display:"flex", gap:16, marginTop:2 }}>
        <span style={{ color:GREY, minWidth:52 }}>04:18:03</span>
        <span style={{ color:"#39d98a" }}>awaiting next cycle {cursor}</span>
      </div>
    </div>
  );
}

// ─── SCORE PANEL ─────────────────────────────────────────────────────────────
function ScorePanel({ s }) {
  return (
    <div style={{ display:"grid", gridTemplateColumns:"1fr 1px 1fr", border:`1px solid ${GREY}` }}>
      <div style={{ padding:"20px 20px" }}>
        <div style={{ fontSize:7, letterSpacing:"0.25em", color:MID, marginBottom:10 }}>GREYMARKET AGENT</div>
        <div style={{ fontSize:56, fontFamily:"monospace", fontWeight:200, color:OC.DELIVERED, lineHeight:1 }}>{s.delivered}</div>
        <div style={{ fontSize:7, color:MID, fontStyle:"italic", marginBottom:16 }}>deliveries</div>

        {/* xp bar */}
        <div style={{ marginBottom:16 }}>
          <div style={{ display:"flex", justifyContent:"space-between", marginBottom:4 }}>
            <span style={{ fontSize:7, letterSpacing:"0.15em", color:MID }}>LVL {s.agentLevel}</span>
            <span style={{ fontSize:7, color:"#f0a500", fontFamily:"monospace" }}>{s.agentXP}/{s.xpToNext} XP</span>
          </div>
          <div style={{ height:2, background:FAINT }}>
            <div style={{ height:"100%", width:`${(s.agentXP/s.xpToNext)*100}%`, background:"#f0a500" }}/>
          </div>
        </div>

        {/* streak */}
        <div>
          <div style={{ fontSize:7, letterSpacing:"0.15em", color:MID, marginBottom:5 }}>STREAK</div>
          <div style={{ display:"flex", gap:3 }}>
            {Array.from({length:s.longestStreak},(_,i)=>(
              <div key={i} style={{ width:7, height:7, borderRadius:1,
                background: i<s.currentStreak ? OC.DELIVERED : FAINT,
                border: `1px solid ${i<s.currentStreak ? OC.DELIVERED : GREY}`,
              }}/>
            ))}
          </div>
          <div style={{ fontSize:7, color:OC.DELIVERED, marginTop:4, fontFamily:"monospace" }}>{s.currentStreak} consecutive</div>
        </div>
      </div>

      <div style={{ background:GREY }}/>

      <div style={{ padding:"20px 20px" }}>
        <div style={{ fontSize:7, letterSpacing:"0.25em", color:MID, marginBottom:10 }}>U.S. CBP</div>
        <div style={{ fontSize:56, fontFamily:"monospace", fontWeight:200, color:OC.SEIZED, lineHeight:1 }}>{s.seized}</div>
        <div style={{ fontSize:7, color:MID, fontStyle:"italic", marginBottom:16 }}>seizures</div>

        {/* enforcement rate */}
        <div style={{ marginBottom:12 }}>
          <div style={{ display:"flex", justifyContent:"space-between", marginBottom:4 }}>
            <span style={{ fontSize:7, letterSpacing:"0.15em", color:MID }}>ENFORCEMENT RATE</span>
            <span style={{ fontSize:7, color:OC.SEIZED, fontFamily:"monospace" }}>{s.cbpWinRate}%</span>
          </div>
          <div style={{ height:2, background:FAINT }}>
            <div style={{ height:"100%", width:`${s.cbpWinRate}%`, background:OC.SEIZED }}/>
          </div>
        </div>

        <div>
          <div style={{ display:"flex", justifyContent:"space-between", marginBottom:4 }}>
            <span style={{ fontSize:7, letterSpacing:"0.15em", color:MID }}>AGENT BEAT RATE</span>
            <span style={{ fontSize:7, color:OC.DELIVERED, fontFamily:"monospace" }}>{s.beatRate}%</span>
          </div>
          <div style={{ height:2, background:FAINT }}>
            <div style={{ height:"100%", width:`${s.beatRate}%`, background:OC.DELIVERED }}/>
          </div>
          <div style={{ fontSize:7, color:MID, marginTop:4, fontStyle:"italic" }}>cleared customs undetected</div>
        </div>
      </div>
    </div>
  );
}

// ─── TICKER ───────────────────────────────────────────────────────────────────
function Ticker() {
  const items = [...RECEIPTS,...RECEIPTS];
  return (
    <div style={{
      overflow:"hidden", whiteSpace:"nowrap",
      fontSize:8, letterSpacing:"0.12em", color:MID,
      padding:"7px 0",
      borderTop:`1px solid ${GREY}`, borderBottom:`1px solid ${GREY}`,
      background:DIM,
    }}>
      <div style={{ display:"inline-block", animation:"ticker 45s linear infinite" }}>
        {items.map((r,i)=>(
          <span key={i} style={{ paddingRight:40 }}>
            <span style={{ color:OC[r.outcome] }}>{OS[r.outcome]}</span>
            {" "}<span style={{ color:PAPER, opacity:0.6 }}>{r.id}</span>
            {" "}· {r.brand} · {r.tracking} · ${r.acquisitionPrice} · risk:<span style={{ color: r.riskScore>75?OC.SEIZED:r.riskScore>45?OC["IN TRANSIT"]:OC.DELIVERED }}>{r.riskScore}</span> ·
          </span>
        ))}
      </div>
    </div>
  );
}

// ─── MAIN APP ─────────────────────────────────────────────────────────────────
export default function GreyMarket() {
  const [tab, setTab] = useState("map");
  const [activeReceipt, setActiveReceipt] = useState(null);

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:ital,wght@0,200;0,300;0,400;0,500;1,300&family=Playfair+Display:ital,wght@0,700;1,400&display=swap');
        @keyframes ticker { 0%{transform:translateX(0)} 100%{transform:translateX(-50%)} }
        * { box-sizing:border-box; margin:0; padding:0; }
        ::-webkit-scrollbar { width:4px; } ::-webkit-scrollbar-track { background:${BG}; } ::-webkit-scrollbar-thumb { background:${GREY}; }
      `}</style>
      <Scanlines/>

      <div style={{ background:BG, minHeight:"100vh", fontFamily:"'IBM Plex Mono',monospace", color:PAPER }}>

        {/* top bar */}
        <div style={{
          background:DIM, padding:"9px 24px",
          display:"flex", justifyContent:"space-between", alignItems:"center",
          fontSize:8, letterSpacing:"0.18em", color:MID,
          borderBottom:`1px solid ${GREY}`,
        }}>
          <span style={{ color:"#5a5550" }}>GREYMARKET · AUTONOMOUS ACQUISITION AGENT · BASE MAINNET · SPIRIT PROTOCOL</span>
          <span><span style={{ color:OC.DELIVERED }}>● </span><span style={{ color:MID }}>ACTIVE · 2026-03-10 · 00:00 UTC RESET</span></span>
        </div>

        {/* masthead */}
        <div style={{
          padding:"28px 24px 20px",
          display:"grid", gridTemplateColumns:"1fr auto", alignItems:"end", gap:20,
          borderBottom:`1px solid ${GREY}`,
        }}>
          <div>
            <div style={{ fontSize:7, letterSpacing:"0.35em", color:MID, textTransform:"uppercase", marginBottom:8 }}>
              Autonomous Acquisition Agent · Faux Luxury Archive
            </div>
            <div style={{
              fontFamily:"'Playfair Display',serif",
              fontSize:"clamp(36px,7vw,72px)", fontWeight:700,
              letterSpacing:"-0.02em", lineHeight:0.9, color:PAPER,
            }}>
              Grey<br/>Market
            </div>
          </div>
          <div style={{ fontSize:7.5, letterSpacing:"0.12em", color:MID, textAlign:"right", lineHeight:2 }}>
            <div style={{ fontSize:9, color:PAPER, marginBottom:4 }}>ADDIE WAGENKNECHT</div>
            GENESIS 10 · SPIRIT PROTOCOL<br/>
            GM-0041 · LVL {ARCHIVE.agentLevel} · {ARCHIVE.agentXP.toLocaleString()} XP
          </div>
        </div>

        <Ticker/>

        {/* tabs */}
        <div style={{
          display:"flex", borderBottom:`1px solid ${GREY}`,
          background:DIM, padding:"0 24px",
        }}>
          {[["map","Acquisition Map"],["cards","Receipt Cards"],["score","Scoreboard"],["log","Agent Log"],["statement","Statement"]].map(([k,l])=>(
            <button key={k} onClick={()=>setTab(k)} style={{
              background:"none", border:"none", cursor:"pointer",
              padding:"10px 16px", fontSize:8, letterSpacing:"0.2em", textTransform:"uppercase",
              color: tab===k ? PAPER : MID,
              borderBottom: tab===k ? `1px solid ${PAPER}` : "1px solid transparent",
              fontFamily:"'IBM Plex Mono',monospace", marginBottom:-1,
            }}>{l}</button>
          ))}
        </div>

        {/* ── MAP TAB ── */}
        {tab==="map" && (
          <div>
            <WorldMap active={activeReceipt} onSelect={setActiveReceipt}/>
            <div style={{ padding:"16px 24px", borderBottom:`1px solid ${GREY}` }}>
              <div style={{ fontSize:7, letterSpacing:"0.2em", color:MID, marginBottom:10 }}>
                SELECT ACQUISITION — CLICK NODE ON MAP TO FILTER ROUTE
              </div>
              <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
                {RECEIPTS.map((r,i)=>(
                  <button key={i} onClick={()=>setActiveReceipt(activeReceipt===i?null:i)} style={{
                    background: activeReceipt===i ? OC[r.outcome]+"22" : "transparent",
                    border:`1px solid ${activeReceipt===i ? OC[r.outcome] : GREY}`,
                    color: activeReceipt===i ? OC[r.outcome] : MID,
                    padding:"6px 12px", fontSize:8, fontFamily:"'IBM Plex Mono',monospace",
                    letterSpacing:"0.1em", cursor:"pointer",
                  }}>
                    {OS[r.outcome]} {r.id} {r.brand}
                  </button>
                ))}
              </div>
            </div>

            {/* active receipt detail */}
            {activeReceipt !== null && (() => {
              const r = RECEIPTS[activeReceipt];
              const color = OC[r.outcome];
              return (
                <div style={{ padding:"20px 24px", display:"grid", gridTemplateColumns:"1fr 1fr 1fr 1fr", gap:1, background:GREY }}>
                  {[
                    ["OBJECT", `${r.brand} ${r.item}`],
                    ["TRACKING", r.tracking],
                    ["PRICE", `$${r.acquisitionPrice} / retail $${r.retailPrice.toLocaleString()}`],
                    ["RISK", `${r.riskScore}/100 · ${r.detectionOdds}`],
                    ["PLATFORM", r.platform],
                    ["SELLER", r.seller],
                    ["ROUTE", r.route],
                    ["DECLARED AS", r.declaredAs],
                    ["STATUS", r.outcome],
                    ["NOTE", r.outcomeNote],
                    ["BLOCK", r.block],
                    ["XP", r.agentXP > 0 ? `+${r.agentXP}` : "0 (seized)"],
                  ].map(([label, value], i)=>(
                    <div key={i} style={{ background:BG, padding:"10px 14px" }}>
                      <div style={{ fontSize:6.5, letterSpacing:"0.2em", color:MID, marginBottom:4 }}>{label}</div>
                      <div style={{ fontSize:10, fontFamily:"'IBM Plex Mono',monospace",
                        color: label==="STATUS"?color: label==="XP"&&r.agentXP>0?"#f0a500": label==="RISK"&&r.riskScore>75?OC.SEIZED: PAPER,
                        lineHeight:1.4 }}>
                        {value}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        )}

        {/* ── CARDS TAB ── */}
        {tab==="cards" && (
          <div style={{ padding:"24px" }}>
            <div style={{ fontSize:7, letterSpacing:"0.2em", color:MID, marginBottom:16 }}>
              ONCHAIN RECEIPT ARTIFACTS · EACH CARD IS A GENERATIVE PROVENANCE DOCUMENT
            </div>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(280px, 1fr))", gap:1, background:GREY }}>
              {RECEIPTS.map((r,i)=>(
                <div key={i} style={{ background:BG }}>
                  <OnchainCard receipt={r}/>
                  <div style={{ padding:"10px 12px", borderTop:`1px solid ${GREY}` }}>
                    <div style={{ fontSize:7, color:MID, lineHeight:1.9, fontFamily:"monospace" }}>
                      <span style={{ color:OC[r.outcome] }}>{OS[r.outcome]} {r.outcome}</span>{" · "}
                      Day {r.day}{" · "}risk: <span style={{ color:r.riskScore>75?OC.SEIZED:r.riskScore>45?OC["IN TRANSIT"]:OC.DELIVERED }}>{r.riskScore}</span><br/>
                      <span style={{ color:"#5a5550" }}>{r.ipfs.slice(0,32)}…</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── SCORE TAB ── */}
        {tab==="score" && (
          <div style={{ padding:"24px" }}>
            <ScorePanel s={ARCHIVE}/>
            <div style={{ marginTop:1 }}>
              {/* outcome bar */}
              <div style={{ border:`1px solid ${GREY}`, borderTop:"none", padding:"16px 20px" }}>
                <div style={{ fontSize:7, letterSpacing:"0.2em", color:MID, marginBottom:8 }}>OUTCOME DISTRIBUTION · 41 ACQUISITIONS</div>
                <div style={{ height:12, display:"flex", background:FAINT, marginBottom:8 }}>
                  {[
                    {pct:(23/41)*100, color:OC.DELIVERED},
                    {pct:(11/41)*100, color:OC.SEIZED},
                    {pct:(5/41)*100,  color:OC["IN TRANSIT"]},
                    {pct:(2/41)*100,  color:OC.LOST},
                  ].map((seg,i)=>(
                    <div key={i} style={{ width:`${seg.pct}%`, background:seg.color, borderRight:i<3?`1px solid ${BG}`:"none" }}/>
                  ))}
                </div>
                <div style={{ display:"flex", gap:20, fontSize:7.5, fontFamily:"monospace" }}>
                  {[[OC.DELIVERED,"✓ 23 delivered"],[OC.SEIZED,"✗ 11 seized"],[OC["IN TRANSIT"],"⟳ 5 transit"],[OC.LOST,"? 2 lost"]].map(([c,l],i)=>(
                    <span key={i} style={{ color:c }}>{l}</span>
                  ))}
                </div>
              </div>
              {/* risk table */}
              <div style={{ border:`1px solid ${GREY}`, borderTop:"none" }}>
                <div style={{ display:"grid", gridTemplateColumns:"70px 1fr 60px 90px 90px 70px", background:DIM, padding:"6px 0" }}>
                  {["ID","OBJECT","RISK","ODDS","ROUTE","OUT"].map((h,i)=>(
                    <div key={i} style={{ fontSize:6.5, letterSpacing:"0.2em", color:GREY, padding:"0 14px" }}>{h}</div>
                  ))}
                </div>
                {RECEIPTS.map((r,i)=>{
                  const rc=r.riskScore>75?OC.SEIZED:r.riskScore>45?OC["IN TRANSIT"]:OC.DELIVERED;
                  return (
                    <div key={i} style={{ display:"grid", gridTemplateColumns:"70px 1fr 60px 90px 90px 70px", alignItems:"center", borderTop:`1px solid ${FAINT}`, padding:"10px 0" }}>
                      <div style={{ padding:"0 14px", fontSize:8, color:MID }}>{r.id}</div>
                      <div style={{ padding:"0 14px" }}>
                        <div style={{ fontSize:10, fontFamily:"monospace", color:PAPER }}>{r.brand}</div>
                        <div style={{ fontSize:7.5, color:MID, fontStyle:"italic" }}>{r.item}</div>
                      </div>
                      <div style={{ padding:"0 14px", fontSize:13, fontFamily:"monospace", fontWeight:300, color:rc }}>{r.riskScore}</div>
                      <div style={{ padding:"0 14px", fontSize:7.5, fontFamily:"monospace", color:MID }}>{r.detectionOdds}</div>
                      <div style={{ padding:"0 14px", fontSize:7, fontFamily:"monospace", color:MID }}>{r.route.split("/")[0]}</div>
                      <div style={{ padding:"0 14px" }}>
                        <span style={{ color:OC[r.outcome], fontSize:10 }}>{OS[r.outcome]}</span>
                        {r.agentXP>0&&<div style={{ fontSize:6.5, color:"#f0a500" }}>+{r.agentXP}xp</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ── LOG TAB ── */}
        {tab==="log" && (
          <div style={{ padding:"24px" }}>
            <TerminalLog/>
          </div>
        )}

        {/* ── STATEMENT TAB ── */}
        {tab==="statement" && (
          <div style={{ padding:"24px", maxWidth:640 }}>
            {[
              "A Birkin costs $10,000 and has a waitlist. A replica costs $89 and ships in two weeks. The counterfeit is not a deviation from the system — it is the system's inverse.",
              "GreyMarket builds an archive of faux luxury with full provenance for objects that were never meant to have provenance.",
              "Every successful delivery proves enforcement failed. Every seizure proves it tried. The agent persists because the shadows persist.",
              "The luxury industry spends billions to make this archive impossible. The agent builds it anyway.",
            ].map((p,i)=>(
              <div key={i} style={{
                borderLeft:`1px solid ${i%2===0?GREY:FAINT}`,
                paddingLeft:20, marginBottom:28,
              }}>
                <p style={{ fontFamily:"'Playfair Display',serif", fontSize:15, lineHeight:1.9, color: i===3?MID:PAPER }}>{p}</p>
              </div>
            ))}
          </div>
        )}

        {/* footer */}
        <div style={{
          marginTop:40, padding:"16px 24px",
          borderTop:`1px solid ${GREY}`,
          display:"flex", justifyContent:"space-between",
          fontSize:7, color:GREY, letterSpacing:"0.12em", lineHeight:2,
        }}>
          <div>GREYMARKET · GM-0041 · ADDIE WAGENKNECHT · GENESIS 10</div>
          <div style={{ textAlign:"right" }}>SPIRIT PROTOCOL · BASE MAINNET · ARCHIVE GROWS DAILY</div>
        </div>
      </div>
    </>
  );
}
