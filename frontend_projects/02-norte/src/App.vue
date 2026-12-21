<script setup lang="ts">
import { computed, shallowRef, ref, toRaw } from "vue";
import {
  ArrowRight,
  ArrowLeftRight,
  History,
  SlidersHorizontal,
  Download,
  Check,
  RotateCcw,
  ArrowUpRight,
  PackageCheck,
  Boxes,
  MapPinned,
  Info,
  X,
} from "lucide-vue-next";
import Network from "./Network.vue";
import seed from "./seed.json";
import { plan, apply, balance, type Snapshot, type Move } from "./plan";
const offline = true;
const factors = ref([0, 0, 0]);
const initial = (): Snapshot => ({
  ...structuredClone(seed),
  revision: 0,
  history: [],
});
const state = shallowRef<Snapshot>(initial());
const tab = ref(0),
  demand = ref(100),
  capacity = ref(65),
  modal = ref<HTMLDialogElement>();
const busy = ref(!offline),
  error = ref(""),
  info = ref(false);
const preview = computed(() =>
  plan(state.value, demand.value, capacity.value, factors.value),
);
const inventory = computed(() =>
  balance(state.value, demand.value, factors.value),
);
const money = (n: number) => "$" + n.toLocaleString("es-CO");
const sum = (moves: Move[]) => moves.reduce((s, m) => s + m.units, 0);
const unitGain = (m: Move) =>
  state.value.items[m.sku].margin - state.value.cost[m.origin][m.dest];
let pending = "";
function confirmPlan() {
  pending = crypto.randomUUID();
  modal.value?.showModal();
}
async function send() {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  const payload = {
    id: pending,
    factors: [...factors.value],
    demand: demand.value,
    limit: capacity.value,
    moves: preview.value.moves,
  };
  try {
    if (offline)
      state.value = apply(toRaw(state.value), {
        ...payload,
        time: new Date().toISOString(),
        gain: preview.value.gain,
      });
    tab.value = 2;
  } catch (e) {
    error.value =
      e instanceof Error && !(e instanceof TypeError)
        ? e.message
        : "No se pudo confirmar. Actualiza para comprobar el historial.";
  } finally {
    modal.value?.close();
    busy.value = false;
  }
}
function csv(moves: Move[]) {
  const rows = [
    ["Producto", "Origen", "Destino", "Unidades", "Margen neto estimado COP"],
    ...moves.map((m) => [
      state.value.items[m.sku].name,
      state.value.stores[m.origin],
      state.value.stores[m.dest],
      m.units,
      m.units * unitGain(m),
    ]),
  ];
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(["\ufeff" + rows.map((row) => row.join(";")).join("\r\n")], {
      type: "text/csv;charset=utf-8",
    }),
  );
  link.download = "Norte-traslados.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 500);
}
</script>
<template>
  <header>
    <div class="wrap top">
      <div class="brand">
        <svg width="31" height="32" viewBox="0 0 32 32">
          <path
            d="M1 30L12 2H20L9 30Z M14 30L24 5L31 30H23L22 22L19 30Z"
            fill="#80edc2"
          /></svg
        >Norte
      </div>
      <nav>
        <button
          v-for="(label, i) in ['Planificador', 'Inventario', 'Historial']"
          :key="i"
          :class="{ active: tab === i }"
          @click="tab = i"
        >
          {{ label }}
        </button>
      </nav>
      <span class="version"
        ><i></i>{{ offline ? "Demo local" : "API local" }} · Datos
        ficticios</span
      >
    </div>
  </header>
  <main class="wrap">
    <div class="heading">
      <div>
        <small>OPERACIONES &nbsp; / &nbsp; 3 SEDES</small>
        <h1>
          {{
            [
              "Plan de traslados",
              "Inventario por sede",
              "Historial de traslados",
            ][tab]
          }}
        </h1>
      </div>
      <button class="white" aria-label="Cómo funciona" @click="info = !info">
        <Info /> Cómo funciona
      </button>
    </div>
    <div v-if="info" class="notice">
      <button @click="info = false" aria-label="Cerrar"><X /></button>El plan
      cubre la demanda estimada de un día con excedentes de otras sedes.
      Prioriza cada unidad por su margen menos el costo de moverla. La demanda
      se redondea hacia arriba por producto y sede. La capacidad es compartida y
      los costos son lineales. El margen es una estimación en COP, sujeta a que
      se venda cada unidad.
      {{
        offline
          ? "Al recargar se reinicia la demo."
          : "Los cambios se guardan en SQLite."
      }}
    </div>
    <div v-if="error" class="notice">
      {{ error }} <button @click="error = ''">Cerrar</button>
    </div>
    <template v-if="tab === 0">
      <div class="stats">
        <div>
          <span><Boxes /> Faltantes iniciales</span
          ><strong>{{ preview.missing }} <em>unidades</em></strong>
        </div>
        <div>
          <span><PackageCheck /> Faltantes cubiertos</span
          ><strong
            >{{ preview.total }} <em>de {{ preview.missing }}</em></strong
          >
          <div class="meter">
            <b
              :style="{
                width: (100 * preview.total) / (preview.missing || 1) + '%',
              }"
            ></b>
          </div>
        </div>
        <div class="green">
          <span><ArrowUpRight /> Margen recuperable</span
          ><strong>{{ money(preview.gain) }} <em>COP</em></strong>
        </div>
      </div>
      <div class="split">
        <section class="map">
          <Network :moves="preview.moves" :stores="state.stores" />
        </section>
        <section class="controls">
          <h2>
            <SlidersHorizontal /> Simular demanda
            <button
              title="Restablecer parámetros"
              aria-label="Restablecer parámetros"
              @click="
                demand = 100;
                capacity = 65;
                factors = [0, 0, 0];
              "
            >
              <RotateCcw />
            </button>
          </h2>
          <label
            >Demanda prevista <b>{{ demand }} %</b
            ><input
              type="range"
              v-model.number="demand"
              min="70"
              max="150"
              step="5"
          /></label>
          <label
            >Capacidad de traslado <b>{{ capacity }} u.</b
            ><input
              type="range"
              v-model.number="capacity"
              min="0"
              max="150"
              step="5"
          /></label>
          <details>
            <summary style="cursor: pointer">
              Ajustar por sede (puntos porcentuales)
            </summary>
            <label
              v-for="(store, i) in state.stores"
              :key="store"
              style="display: block; margin: 12px 0"
              >{{ store }} <b>{{ demand + factors[i] }} %</b>
              <input
                type="range"
                v-model.number="factors[i]"
                min="-40"
                max="40"
                step="5"
            /></label>
          </details>
          <p>
            Quedarían <b>{{ preview.missing - preview.total }} unidades</b> por
            cubrir.
          </p>
          <button
            class="primary"
            :disabled="!preview.total || busy || !!error"
            @click="confirmPlan"
          >
            Revisar plan <ArrowRight />
          </button>
        </section>
      </div>
      <section>
        <div class="bar">
          <h2>
            <ArrowLeftRight /> Traslados sugeridos
            <em>{{ preview.moves.length }}</em>
          </h2>
          <button
            class="white"
            :disabled="!preview.total"
            @click="csv(preview.moves)"
          >
            <Download /> CSV
          </button>
        </div>
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Origen</th>
                <th>Destino</th>
                <th>Unidades</th>
                <th>Margen neto estimado</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="m in preview.moves"
                :key="[m.sku, m.origin, m.dest].join()"
              >
                <td>{{ state.items[m.sku].name }}</td>
                <td>{{ state.stores[m.origin] }}</td>
                <td>{{ state.stores[m.dest] }}</td>
                <td>{{ m.units }}</td>
                <td>{{ money(unitGain(m) * m.units) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="empty" v-if="!preview.total">
          Sin traslados posibles con estos parámetros.
        </p>
      </section>
    </template>
    <section v-else-if="tab === 1">
      <div class="bar">
        <h2><MapPinned /> Existencias y saldo frente a la demanda por sede</h2>
      </div>
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>Producto</th>
              <th v-for="n in state.stores">{{ n }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(item, k) in state.items">
              <td>{{ item.name }}</td>
              <td v-for="(u, i) in item.stock">
                {{ u }} u.
                <b :class="inventory[k][i] < 0 ? 'low' : 'ok'"
                  >{{ inventory[k][i] > 0 ? "+" : "" }}{{ inventory[k][i] }}</b
                >
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="empty">
        El saldo indica el excedente (+) o faltante (−) de cada producto para un
        día.
      </p>
    </section>
    <template v-else
      ><section v-if="!state.history.length" class="empty">
        Aún no hay planes confirmados.
      </section>
      <section v-for="entry in state.history" :key="entry.id">
        <div class="bar">
          <h2>
            <History /> {{ new Date(entry.time).toLocaleString("es-CO") }}
          </h2>
          <button class="white" @click="csv(entry.moves)">
            <Download /> CSV
          </button>
        </div>
        <p class="pad">
          {{ sum(entry.moves) }} unidades · {{ money(entry.gain) }} COP
          estimados · Demanda por sede
          {{ entry.factors.map((f) => f + entry.demand).join(" / ") }} % ·
          Capacidad {{ entry.limit }}
        </p>
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Origen</th>
                <th>Destino</th>
                <th>Unidades</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="m in entry.moves">
                <td>{{ state.items[m.sku].name }}</td>
                <td>{{ state.stores[m.origin] }}</td>
                <td>{{ state.stores[m.dest] }}</td>
                <td>{{ m.units }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section></template
    >
    <footer>
      <a href="https://portfolio-daniellosada.vercel.app/web-portfolio"
        >Portafolio ↗</a
      >
      · Norte &nbsp; / &nbsp;
      {{
        offline
          ? "Simulación en memoria. Recarga para reiniciar."
          : "Inventario local · Versión " + state.revision
      }}
    </footer>
  </main>
  <dialog ref="modal">
    <h2>Confirmar {{ preview.total }} unidades</h2>
    <p>
      Se aplicarán {{ preview.moves.length }} traslados al inventario de prueba.
      Demanda por sede {{ factors.map((f) => f + demand).join(" / ") }} %.
    </p>
    <ul>
      <li v-for="m in preview.moves">
        {{ m.units }} × {{ state.items[m.sku].name }} ·
        {{ state.stores[m.origin] }} → {{ state.stores[m.dest] }}
      </li>
    </ul>
    <div class="bar">
      <button @click="modal?.close()">Volver</button
      ><button class="primary" :disabled="busy" @click="send">
        <Check /> Confirmar
      </button>
    </div>
  </dialog>
</template>
