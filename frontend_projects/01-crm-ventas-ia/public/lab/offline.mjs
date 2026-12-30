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
export function database(name) {
  const handle = new Promise((resolve, reject) => {
    const req = indexedDB.open("dl-" + name, 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("entries", { keyPath: "id" });
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
  async function call(method, arg) {
    const db = await handle;
    return new Promise((resolve, reject) => {
      const txn = db.transaction(
        "entries",
        method === "getAll" ? "readonly" : "readwrite",
      );
      const store = txn.objectStore("entries");
      const request = method === "getAll" ? store.getAll() : store[method](arg);
      txn.oncomplete = () => resolve(request.result);
      txn.onabort = () => reject(txn.error || Error("Operación cancelada"));
    });
  }
  return {
    all: () => call("getAll"),
    add: (x) => call("add", x),
    put: (x) => call("put", x),
    remove: (id) => call("delete", id),
    replaceAll: async (records) => {
      const db = await handle;
      return new Promise((resolve,reject) => {
        const txn = db.transaction("entries","readwrite");
        txn.oncomplete = () => resolve();
        txn.onabort = () => reject(txn.error || Error("Restauración cancelada; no se modificaron datos."));
        try {
          const store = txn.objectStore("entries");
          store.clear();
          for (const row of records) store.add(row);
        } catch (err) { txn.abort(); }
      });
    },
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
