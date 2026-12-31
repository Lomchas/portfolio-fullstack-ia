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
import { parseInventory, template } from "./inventory";
import { readBackup } from "./backup";
import { parseAdjustments, reviewAdjustments, applyAdjustments, residualEnvelope, type AdjustmentEnvelope } from "./ops";
const key = "norte-inventario-v2";
let last: string | null = null;
const recovery = ref(false);
const edit = ref(false);
const draft = ref("");
const stores = ref<string[]>([]);
const costs = ref<number[]>([]);
const own = ref(false);
function configure() {
  draft.value = template(state.value);
  stores.value = [...state.value.stores];
  const c = state.value.cost;
  costs.value = [c[0][1], c[0][2], c[1][2]];
  edit.value = true;
}
async function readFile(e: Event) {
  try {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    if (f.size > 150000) throw Error("Máximo 150 KB");
    draft.value = await f.text();
  } catch (e) {
    error.value = (e as Error).message;
  }
}
async function persist(next: Snapshot, custom: boolean) {
  const expected = last;
  const save = () => {
    if (expected !== last || localStorage.getItem(key) !== expected)
      throw Error(
        "El inventario cambió en otra pestaña. Recarga para revisarlo.",
      );
    const serialized = JSON.stringify({ next, custom });
    localStorage.setItem(key, serialized);
    last = serialized;
    state.value = next;
    own.value = custom;
    recovery.value = false;
  };
  if (navigator.locks) await navigator.locks.request(key, save);
  else save();
}
async function replaceInventory(useExample = false) {
  try {
    const [a, b, c] = costs.value;
    const net = useExample
      ? seed
      : parseInventory(draft.value, stores.value, [
          [0, a, b],
          [a, 0, c],
          [b, c, 0],
        ]);
    if (
      (recovery.value || own.value || state.value.history.length || state.value.adjustments?.length) &&
      !confirm(
        "Se reemplazarán el inventario y el historial local. Exporta primero los movimientos que necesites. ¿Continuar?",
      )
    )
      return;
    await persist({ ...net, history: [], revision: 0 }, !useExample);
    demand.value = 100;
    capacity.value = 65;
    factors.value = [0, 0, 0];
    tab.value = 0;
    edit.value = false;
    error.value = "";
  } catch (e) {
    error.value = (e as Error).message;
  }
}
function sheet() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + template(state.value)]));
  a.download = "inventario.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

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
const busy = ref(false),
  error = ref(""),
  info = ref(false);
try {
  last = localStorage.getItem(key);
  if (last !== null) {
    const saved = readBackup(last);
    state.value = saved.next;
    own.value = saved.custom;
  }
} catch {
  recovery.value = true;
  error.value = "No se pudieron leer los datos guardados. Se muestra el ejemplo sin sustituir el original.";
}
function downloadBackup(original = false) {
  const data = original ? last : JSON.stringify({next: state.value, custom: own.value});
  if (data === null) return;
  const a=document.createElement("a");
  const url=URL.createObjectURL(new Blob([data], {type:"application/json"}));
  a.href=url;a.download=original?"norte-original.json":"norte-respaldo.json";a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}
async function restoreBackup(e: Event) {
  const input=e.target as HTMLInputElement;
  try {
    const file=input.files?.[0]; if(!file)return;
    if(file.size>5_000_000)throw Error("Máximo 5 MB.");
    const restored=readBackup(await file.text());
    if(!confirm("¿Reemplazar el inventario e historial local con esta copia?"))return;
    await persist(restored.next,restored.custom);
    error.value="";edit.value=false;tab.value=1;
  } catch(err) {error.value=String((err as Error).message);}
  finally {input.value="";}
}
const proposal=shallowRef<AdjustmentEnvelope>();
const selectedAdjustments=ref<string[]>([]);
const adjustmentRevision=ref(0);
const adjustmentReview=computed(()=>proposal.value?reviewAdjustments(state.value,proposal.value):[]);
const adjustmentLabels:Record<string,string>={ready:"Listo",conflict:"Conflicto",duplicate:"Ya aplicado",unknown:"Sede/producto no encontrado",unchanged:"Sin diferencia"};
async function loadAdjustments(e:Event){
  const input=e.target as HTMLInputElement;
  try{
    const file=input.files?.[0];if(!file)return;
    if(file.size>2*1024*1024)throw Error("Máximo 2 MiB.");
    const before=state.value, parsed=parseAdjustments(await file.text());
    if(before!==state.value)throw Error("Inventario cambió durante la importación.");
    proposal.value=parsed;selectedAdjustments.value=[];adjustmentRevision.value=before.revision;error.value="";tab.value=1;edit.value=false;
  }catch(e){error.value=(e as Error).message;}finally{input.value="";}
}
async function confirmAdjustments(){
  if(!proposal.value||busy.value||recovery.value||!selectedAdjustments.value.length)return;
  if(!confirm("¿Aplicar únicamente los ajustes seleccionados al inventario local? La diferencia quedará registrada."))return;
  busy.value=true;
  try{
    const next=applyAdjustments(state.value,proposal.value,selectedAdjustments.value,adjustmentRevision.value,new Date().toISOString());
    await persist(next,true);selectedAdjustments.value=[];adjustmentRevision.value=state.value.revision;error.value="";
  }catch(e){error.value=(e as Error).message;}finally{busy.value=false;}
}
async function exportResidual(){
  if(recovery.value||busy.value)return;
  const before=state.value;
  try{
    const envelope=await residualEnvelope(before,demand.value,[...factors.value],crypto.randomUUID(),new Date().toISOString());
    if(before!==state.value)throw Error("El inventario cambió; exporta de nuevo.");
    const url=URL.createObjectURL(new Blob([JSON.stringify(envelope,null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="norte-necesidades-abasto.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }catch(e){error.value=(e as Error).message;}
}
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
let reviewedRevision = 0;
function confirmPlan() {
  pending = crypto.randomUUID();
  reviewedRevision = state.value.revision;
  modal.value?.showModal();
}
async function send() {
  if (busy.value || recovery.value) return;
  busy.value = true;
  error.value = "";
  const payload = {
    id: pending,
    expectedRevision: reviewedRevision,
    factors: [...factors.value],
    demand: demand.value,
    limit: capacity.value,
    moves: preview.value.moves,
  };
  try {
    await persist(
      apply(toRaw(state.value), {
        ...payload,
        time: new Date().toISOString(),
        gain: preview.value.gain,
      }),
      own.value,
    );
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
        ><i></i>{{ own ? "Inventario local" : "Ejemplo" }} · 3 sedes</span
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
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <button
          class="white"
          id="import"
          @click="edit ? (edit = false) : configure()"
        >
          {{ edit ? "Cerrar editor" : "Cargar inventario" }}
        </button>
        <button class="white" aria-label="Cómo funciona" @click="info = !info">
          <Info /> Cómo funciona
        </button>
      </div>
    </div>
    <div v-if="info" class="notice">
      <button @click="info = false" aria-label="Cerrar"><X /></button>El plan
      cubre la demanda estimada de un día con excedentes de otras sedes.
      Prioriza cada unidad por su margen menos el costo de moverla. La demanda
      se redondea hacia arriba por producto y sede. La capacidad es compartida y
      los costos son lineales. El margen es una estimación en COP, sujeta a que
      se venda cada unidad. Los movimientos confirmados se guardan en este
      navegador.
    </div>
    <div v-if="recovery" class="notice" role="alert">El original está protegido. Restaura una copia o aplica un inventario explícitamente.<button @click="downloadBackup(true)" :disabled="last === null">Descargar original</button></div>
    <div class="bar"><button class="white" @click="downloadBackup()">Copia JSON completa</button><label>Restaurar copia JSON <input type="file" accept=".json" @change="restoreBackup"/></label></div>
    <section class="settings">
      <h2>Integraciones locales</h2>
      <div class="bar"><label>Importar ajustes de Conteo <input type="file" accept=".json" :disabled="recovery || busy" @change="loadAdjustments"/></label><button class="white" :disabled="recovery || busy" @click="exportResidual">Exportar faltantes actuales a Abasto</button></div>
      <p>Las propuestas no cambian las existencias hasta que confirmes cada diferencia seleccionada. El residual usa el stock actual y la demanda simulada, no los traslados aún sin confirmar.</p>
      <div v-if="proposal" class="scroll">
        <table><thead><tr><th>Elegir</th><th>Sede · SKU</th><th>Producto</th><th>Esperado / actual</th><th>Contado</th><th>Diferencia</th><th>Estado</th></tr></thead>
        <tbody><tr v-for="row in adjustmentReview" :key="row.record.id"><td><input type="checkbox" :aria-label="'Seleccionar '+row.record.product" :value="row.record.id" v-model="selectedAdjustments" :disabled="row.status!=='ready'||busy"/></td><td>{{row.record.siteId}} · {{row.record.sku}}</td><td>{{row.record.product}}</td><td>{{row.record.expected}} / {{row.current??'—'}}</td><td>{{row.record.counted}}</td><td>{{row.record.delta}}</td><td>{{adjustmentLabels[row.status]}}</td></tr></tbody></table>
      </div>
      <div class="bar" v-if="proposal"><button class="primary" :disabled="busy||!selectedAdjustments.length||recovery" @click="confirmAdjustments">Confirmar ajustes seleccionados</button><button class="white" @click="proposal=undefined;selectedAdjustments=[]">Cerrar revisión</button></div>
      <details v-if="state.adjustments?.length"><summary>Historial de ajustes ({{state.adjustments.length}})</summary><div class="scroll"><table><thead><tr><th>Revisión</th><th>Sede</th><th>SKU / producto</th><th>Antes → después</th><th>Origen y fecha</th></tr></thead><tbody><tr v-for="a in state.adjustments" :key="a.id"><td>{{a.revision}}</td><td>{{a.siteId}}</td><td>{{a.sku}} / {{a.product}}</td><td>{{a.expected}} → {{a.counted}}</td><td>{{a.closureId}} · {{a.id}} · {{a.time}}</td></tr></tbody></table></div></details>
    </section>
    <div v-if="error" class="notice">
      {{ error }} <button @click="error = ''">Cerrar</button>
    </div>
    <section v-if="edit" class="settings">
      <h2>Preparar un inventario de tres sedes</h2>
      <p>
        Usa la plantilla para indicar ventas previstas de un día, stock y margen
        unitario en pesos. Las columnas 1, 2 y 3 siguen el orden de las sedes.
        La carga se guarda en este navegador.
      </p>
      <div class="fields">
        <label v-for="(_, i) in stores"
          >Sede {{ i + 1 }}<input v-model="stores[i]" maxlength="14"
        /></label>
      </div>
      <div class="fields">
        <label v-for="(route, i) in ['1 ↔ 2', '1 ↔ 3', '2 ↔ 3']"
          >Transporte por unidad {{ route }} (COP)<input
            v-model.number="costs[i]"
            type="number"
            min="0"
        /></label>
      </div>
      <div class="bar">
        <button class="white" @click="sheet">Descargar inventario CSV</button
        ><input type="file" accept=".csv" @change="readFile" />
      </div>
      <textarea
        rows="8"
        aria-label="Datos de inventario"
        v-model="draft"
      ></textarea>
      <div class="bar">
        <button class="primary" id="load" @click="replaceInventory()">
          Aplicar inventario</button
        ><button class="white" @click="replaceInventory(true)">
          Restaurar ejemplo
        </button>
      </div>
    </section>
    <template v-else-if="tab === 0">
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
            :disabled="!preview.total || busy || !!error || recovery"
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
      · Norte &nbsp; / &nbsp; Inventario local · Versión {{ state.revision }}
    </footer>
  </main>
  <dialog ref="modal">
    <h2>Confirmar {{ preview.total }} unidades</h2>
    <p>
      Se aplicarán {{ preview.moves.length }} traslados al inventario local.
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
