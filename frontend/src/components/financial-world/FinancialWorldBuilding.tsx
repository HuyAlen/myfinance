import { memo } from "react";
import type { FinancialWorldZone } from "./financialWorldZones";

type PrismProps = {
  x: number;
  y: number;
  width: number;
  depth: number;
  height: number;
  front: string;
  side: string;
  roof: string;
};

function Prism({ x, y, width, depth, height, front, side, roof }: PrismProps) {
  const a = x;
  const b = x + width;
  const c = x + width - depth;
  const d = x - depth;
  const top = y - height;
  return (
    <g>
      <path d={`M ${a} ${top} L ${b} ${top + width / 2} L ${c} ${top + (width + depth) / 2} L ${d} ${top + depth / 2} Z`} fill={roof} stroke={side} strokeWidth=".6" strokeLinejoin="round" />
      <path d={`M ${d} ${top + depth / 2} L ${c} ${top + (width + depth) / 2} L ${c} ${y + (width + depth) / 2} L ${d} ${y + depth / 2} Z`} fill={front} stroke={side} strokeWidth=".6" strokeLinejoin="round" />
      <path d={`M ${b} ${top + width / 2} L ${c} ${top + (width + depth) / 2} L ${c} ${y + (width + depth) / 2} L ${b} ${y + width / 2} Z`} fill={side} stroke={side} strokeWidth=".6" strokeLinejoin="round" />
    </g>
  );
}

function Tree({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0 -1 V-11" stroke="#906D53" strokeWidth="2" strokeLinecap="round" />
      <path d="M0 -22 8 -10 0 -5 -8 -10 Z" fill="#75B89A" />
      <path d="M0 -22 8 -10 0 -5 Z" fill="#438C78" />
    </g>
  );
}

/** Decorative, fixed-size isometric art. Shapes do not encode balances or rankings. */
function FinancialWorldBuilding({ zone }: { zone: FinancialWorldZone }) {
  const colors = { front: zone.color, roof: zone.roof, side: zone.side };
  return (
    <svg viewBox="0 0 180 124" data-financial-world-art="true" aria-hidden="true" focusable="false" className="mx-auto block h-auto w-full max-w-[220px]">
      <path d="M10 83 90 45 170 83 90 121 Z" fill="var(--finance-border-strong)" opacity=".42" />
      <path d="M10 76 90 38 170 76 90 114 Z" fill="var(--finance-surface)" stroke="var(--finance-border)" />
      <path d="M10 76 90 114 90 121 10 83 Z" fill="var(--finance-border-strong)" opacity=".7" />
      <path d="M90 114 170 76 170 83 90 121 Z" fill="var(--finance-border)" />
      <path d="M38 89 118 51 M58 99 138 61 M50 57 130 95" stroke="var(--finance-border)" strokeWidth="1" strokeDasharray="4 4" />
      <Tree x={28} y={76} />
      <Tree x={151} y={77} />
      {zone.id === "wallets" && <>
        <Prism x={84} y={65} width={46} depth={34} height={35} {...colors} />
        <Prism x={84} y={33} width={49} depth={37} height={7} {...colors} />
        {[0, 1, 2].map((n) => <path key={n} d={`M ${59 + n * 12} ${55 + n * 6} v20`} stroke="#E4F2FF" strokeWidth="4" strokeLinecap="round" />)}
      </>}
      {zone.id === "savings" && <>
        <Prism x={84} y={66} width={46} depth={36} height={32} {...colors} />
        <circle cx="75" cy="65" r="12" fill="#D9F2E7" stroke={zone.side} strokeWidth="2" />
        <circle cx="75" cy="65" r="4" fill={zone.side} />
        <path d="M75 57v16M67 65h16" stroke={zone.side} strokeWidth="1.8" />
      </>}
      {zone.id === "investments" && <>
        <Prism x={74} y={64} width={23} depth={20} height={43} {...colors} />
        <Prism x={109} y={65} width={23} depth={21} height={61} {...colors} />
        <Prism x={89} y={82} width={24} depth={22} height={27} {...colors} />
        {[0, 1, 2].map((n) => <path key={n} d={`M92 ${25 + n * 10} l12 6`} stroke="#E8EBFF" strokeWidth="2.5" strokeLinecap="round" />)}
      </>}
      {zone.id === "budgets" && <>
        <Prism x={85} y={70} width={50} depth={40} height={20} {...colors} />
        <Prism x={86} y={48} width={40} depth={31} height={10} {...colors} />
        <path d="M63 61l7 4 12-6M75 67l7 4 12-6" stroke="#FFF5DB" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>}
      {zone.id === "overview" && <>
        <Prism x={90} y={75} width={48} depth={44} height={22} {...colors} />
        <Prism x={88} y={53} width={26} depth={25} height={32} {...colors} />
        <path d="M88 20v-12l22 8-22 5" fill="#8DC2E8" stroke={zone.side} strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M62 65l25 12" stroke="#E1F1FD" strokeWidth="3" strokeLinecap="round" />
      </>}
      {zone.id === "goals" && <>
        <Prism x={86} y={72} width={45} depth={36} height={18} {...colors} />
        <Prism x={86} y={52} width={25} depth={21} height={10} {...colors} />
        <path d="M88 14 94 28 110 30 98 41 101 57 88 49 74 57 77 41 65 30 81 28 Z" fill="#F2CA78" stroke="#9E783A" strokeWidth="1.4" strokeLinejoin="round" />
      </>}
    </svg>
  );
}

// Zone objects are stable registry entries; selection changes need not repaint SVG trees.
export default memo(FinancialWorldBuilding);
