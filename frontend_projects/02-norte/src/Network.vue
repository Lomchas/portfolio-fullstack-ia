<script setup lang="ts">
import { computed } from "vue";
import type { Move } from "./plan";
const props = defineProps<{ stores: string[]; moves: Move[] }>();
const nodes = [
  [147, 123],
  [507, 115],
  [381, 249],
];
const edges = computed(() => {
  const pairs = [
    [0, 1],
    [0, 2],
    [1, 2],
  ];
  return pairs.map(([a, b], i) => {
    const count = (from: number, to: number) =>
      props.moves
        .filter((m) => m.origin === from && m.dest === to)
        .reduce((s, m) => s + m.units, 0);
    const x = count(a, b),
      y = count(b, a);
    return {
      path: [
        "M147 123 Q317 9 507 115",
        "M147 123 Q178 266 381 249",
        "M507 115 Q531 258 381 249",
      ][i],
      value: x + y,
      mid: [
        [325, 66],
        [224, 216],
        [488, 209],
      ][i],
      a,
      b,
    };
  });
});
function sum(i: number, field: "origin" | "dest") {
  return props.moves.reduce((s, m) => s + (m[field] === i ? m.units : 0), 0);
}
</script>
<template>
  <svg
    viewBox="0 0 660 335"
    role="img"
    aria-label="Red esquemática de traslados entre tres sedes"
  >
    <defs>
      <pattern
        id="blocks"
        width="98"
        height="82"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(-21)"
      >
        <rect width="98" height="82" fill="#e8efee" />
        <path
          d="M0 1H98M1 0V82M52 0V82M0 37H98M28 0V37M80 37V82"
          stroke="#fff"
          stroke-width="3"
        />
        <rect x="5" y="5" width="19" height="26" fill="#dfe9e7" rx="2" />
      </pattern>
      <filter id="shadow" x="-50%" y="-50%" width="200%" height="200%">
        <feDropShadow dx="0" dy="2" stdDeviation="3" flood-opacity=".13" />
      </filter>
    </defs>
    <rect width="660" height="335" fill="url(#blocks)" />
    <path
      d="M0 35L95 0H0ZM0 296L115 255L151 335H0ZM660 179L575 217L618 335H660ZM480 0L510 51L645 0Z"
      fill="#cbe6d9"
    />
    <g fill="none" stroke="#fff" stroke-width="7">
      <path
        d="M-5 211L670 -40M23 -5L160 342M48 343L656 108M662 196L318 337M414 -10L562 350M-10 47L150 162L294 332"
      />
      <path
        d="M384 -25C302 72 425 158 330 243S301 307 280 355"
        stroke-width="32"
      />
      <path
        d="M384 -25C302 72 425 158 330 243S301 307 280 355"
        stroke="#aad5e7"
        stroke-width="17"
      />
    </g>
    <text
      x="22"
      y="26"
      font-size="11"
      fill="#516d6c"
      font-weight="800"
      letter-spacing="2"
    >
      RED DE SEDES
    </text>
    <path d="M624 38L632 17L640 38L632 34Z" fill="#234444" />
    <text x="628" y="51" font-size="11">N</text>
    <g v-for="e in edges" :key="e.a + '-' + e.b">
      <path :d="e.path" fill="none" stroke="#fff" stroke-width="7" />
      <path
        :d="e.path"
        fill="none"
        :stroke="e.value ? '#008171' : '#a7bfba'"
        stroke-linecap="round"
        stroke-dasharray="6 6"
        stroke-width="3.5"
      />
      <g v-if="e.value" :transform="'translate(' + e.mid + ')'">
        <rect x="-25" y="-12" width="50" height="24" rx="12" fill="#007466" />
        <text
          text-anchor="middle"
          y="4.5"
          font-size="12"
          font-weight="800"
          fill="white"
        >
          {{ e.value }} u.
        </text>
      </g>
    </g>
    <g v-for="(pos, i) in nodes" :key="i" :transform="'translate(' + pos + ')'">
      <circle r="17" fill="#00b78a" opacity=".19" />
      <circle r="8" fill="#007665" stroke="white" stroke-width="3" />
      <g
        :transform="i === 2 ? 'translate(-77,12)' : 'translate(-77,-70)'"
        filter="url(#shadow)"
      >
        <rect width="154" height="57" rx="10" fill="#102d32" />
        <text
          x="77"
          y="22"
          text-anchor="middle"
          font-weight="800"
          fill="#fff"
          font-size="15"
        >
          {{ stores[i].slice(0, 14) }}
        </text>
        <text
          x="77"
          y="42"
          text-anchor="middle"
          fill="#abf3d8"
          font-size="12.5"
          font-weight="600"
        >
          Envía {{ sum(i, "origin") }} · Recibe {{ sum(i, "dest") }}
        </text>
      </g>
    </g>
    <text x="15" y="318" font-size="11" fill="#45635d">
      Esquema de sedes · Unidades por ruta
    </text>
  </svg>
</template>
