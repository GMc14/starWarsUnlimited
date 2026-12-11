/** cards-hmw-2.js — Homeworlds HMW_091–180 (see cards-hmw.js). */
import { REG, ctrlOf } from './core.js';

const A = REG.abil;

// Military Academy (Fortify): attached base gains "Friendly units gain Overwhelm."
A.HMW_112 = { stat: (s, u) => (ctrlOf(u) === ctrlOf(s) ? { kw: { overwhelm: true } } : null) };
