import { design } from './designer.js';
onmessage = e => {
  try { postMessage({ lines: design(e.data, text => postMessage({ text })) }); }
  catch (err) { postMessage({ error: err.message }); }
};
