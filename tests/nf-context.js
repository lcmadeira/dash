// Os cards usam window.nf (definido em src/core.js) para escrever números em pt-PT.
// Os testes correm cada card num contexto vm próprio sem core.js; este módulo dá a todos
// esses contextos a mesma implementação, lida do próprio core.js.
import { readFileSync } from "node:fs";
import vm from "node:vm";

const core = readFileSync(new URL("../src/core.js", import.meta.url), "utf8");
const start = core.indexOf("window.nf = ");
const end = core.indexOf("window.chg = ", start);
if (start < 0 || end < start) throw new Error("window.nf/nfr não encontrados em src/core.js");
const holder = { window: {} };
vm.runInNewContext(core.slice(start, end), holder);
export const { nf, nfr } = holder.window;

// Os períodos dos valores fixos do card imobiliário vêm de src/config.js, carregado antes dele na página.
const config = readFileSync(new URL("../src/config.js", import.meta.url), "utf8");
const periods = /const IMOB_REFERENCE_PERIODS = Object\.freeze\((\{[^}]*\})\);/.exec(config);
if (!periods) throw new Error("IMOB_REFERENCE_PERIODS não encontrado em src/config.js");
export const IMOB_REFERENCE_PERIODS = vm.runInNewContext(`(${periods[1]})`);

const createContext = vm.createContext.bind(vm);
vm.createContext = (sandbox = {}, ...rest) => {
  if (sandbox && typeof sandbox === "object") {
    if (!("nf" in sandbox)) Object.assign(sandbox, { nf, nfr });
    sandbox.IMOB_REFERENCE_PERIODS ??= IMOB_REFERENCE_PERIODS;
    if (sandbox.window && typeof sandbox.window === "object" && !("nf" in sandbox.window)) Object.assign(sandbox.window, { nf, nfr });
    if (sandbox.window && typeof sandbox.window === "object") {
      sandbox.window.IMOB_REFERENCE_PERIODS ??= IMOB_REFERENCE_PERIODS;
    }
  }
  return createContext(sandbox, ...rest);
};
