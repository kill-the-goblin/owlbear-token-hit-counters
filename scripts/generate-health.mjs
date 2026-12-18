import {mkdir, writeFile} from "node:fs/promises";
const output = new URL("../public/health/",import.meta.url);
await mkdir(output,{recursive:true});
async function svg(name,body) {
  await writeFile(new URL(name+".svg",output),
    `<svg xmlns="http://www.w3.org/2000/svg" width="208" height="208" viewBox="0 0 26 26">${body}</svg>\n`);
}
for (const color of ["242236","16a34a","eab308","ea580c","dc2626","991b1b"]) {
  await svg(color === "242236" ? "track" : color,
    `<rect width="26" height="26" rx="1" ry="4" fill="#${color}"/>`);
}
for (const c of "0123456789/") {
  await svg(c === "/" ? "slash" : c,
    `<text transform="scale(2 1)" x="6.5" y="20.5" text-anchor="middle" font-family="Arial,sans-serif" font-size="21" font-weight="900" fill="white" stroke="#1c152b" stroke-width="1.6" paint-order="stroke">${c}</text>`);
}
for (const name of ["minus","plus"]) {
  await svg(name,`<circle cx="13" cy="13" r="12.5" fill="#302942" stroke="#cdbafa"/><path d="M7 13H19${name==="plus"?"M13 7V19":""}" stroke="white" stroke-width="2.6"/>`);
}
