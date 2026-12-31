import { message, $ } from "./shared.mjs";
export function offline() {
  const status = document.createElement("p");
  status.className = "badge";
  $("footer").before(status);
  status.textContent = "Preparando acceso sin conexión…";
  if (!navigator.serviceWorker) {
    status.textContent = "Este navegador no admite uso sin conexión";
    return;
  }
  navigator.serviceWorker
    .register("./sw.js")
    .then(() => navigator.serviceWorker.ready)
    .then(() => {
      status.textContent = "Disponible sin conexión · Datos locales";
    })
    .catch(
      () => (status.textContent = "No fue posible instalar la caché local"),
    );
}
// Compare a complete snapshot independent of UI sort order. Both comparison and
// change run in one IndexedDB write transaction, serialized across tabs.
export function sameSnapshot(actual, expected) {
  if (!Array.isArray(actual) || !Array.isArray(expected) || actual.length !== expected.length) return false;
  const byId = new Map(expected.map(r => [r.id, JSON.stringify(r)]));
  return byId.size === expected.length && actual.every(r => byId.get(r.id) === JSON.stringify(r));
}
export class LocalConflictError extends Error {
  constructor() { super("Otra pestaña cambió los datos. Se recargó el historial; revisa antes de repetir."); this.name="LocalConflictError"; }
}
export function mutateSnapshot(db, expected, operation) {
  return new Promise((resolve,reject) => {
    const txn=db.transaction("entries","readwrite");
    const store=txn.objectStore("entries");
    let failure;
    txn.oncomplete=()=>resolve();
    txn.onabort=()=>reject(failure || txn.error || Error("Operación cancelada; no se modificaron datos."));
    const request=store.getAll();
    request.onsuccess=()=>{
      try {
        if(!sameSnapshot(request.result,expected)) throw new LocalConflictError();
        operation(store);
      } catch(error) {
        failure=error;txn.abort();
      }
    };
  });
}
export function database(name) {
  const handle = new Promise((resolve, reject) => {
    const req = indexedDB.open("dl-" + name, 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("entries", { keyPath: "id" });
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
  async function read() {
    const db=await handle;
    return new Promise((resolve,reject)=>{
      const txn=db.transaction("entries","readonly");
      const request=txn.objectStore("entries").getAll();
      txn.oncomplete=()=>resolve(request.result);
      txn.onabort=()=>reject(txn.error || Error("Lectura cancelada."));
    });
  }
  const mutate=async(expected,operation)=>mutateSnapshot(await handle,expected,operation);
  return {
    all: read,
    add: (x,expected) => mutate(expected,store=>store.add(x)),
    put: (x,expected) => mutate(expected,store=>store.put(x)),
    remove: (id,expected) => mutate(expected,store=>store.delete(id)),
    replaceAll: (records,expected) => mutate(expected,store=>{
      store.clear();
      for(const row of records) store.add(row);
    }),
  };
}
export async function thumbnail(file) {
  if (!file || !file.size) return "";
  if (file.size > 12000000) throw Error("Elige una imagen de hasta 12 MB.");
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const ratio = Math.min(1, 960 / Math.max(image.width, image.height));
  canvas.width = Math.max(1, image.width * ratio);
  canvas.height = Math.max(1, image.height * ratio);
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL("image/jpeg", 0.75);
}
