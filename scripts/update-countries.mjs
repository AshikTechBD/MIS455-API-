import { writeFile } from 'node:fs/promises';
import { fromArchive } from '../lib/countries.mjs';

const revision = 'ff97f12bb61f8cbc389228d53445f64102cc305f';
const url = `https://gitlab.com/restcountries/restcountries/-/raw/${revision}/src/main/resources/countriesV3.1.json`;
const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
if (!response.ok) throw new Error(`REST Countries archive returned HTTP ${response.status}`);

const archive = await response.json();
if (!Array.isArray(archive)) throw new Error('Unexpected archive format');
const countries = archive.map(fromArchive).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'en'));
if (countries.length !== 250) throw new Error(`Expected 250 records from the pinned archive, received ${countries.length}`);

const records = countries.map((country) => `    ${JSON.stringify(country)}`).join(',\n');
const data = `{\n  "source": "snapshot",\n  "asOf": "2026-02-25",\n  "countries": [\n${records}\n  ]\n}\n`;
await writeFile(new URL('../public/data/countries.json', import.meta.url), data);
console.log(`Wrote ${countries.length} country records to public/data/countries.json.`);
