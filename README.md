# Atlas & Air

**Live website:** [ashiktechbd.github.io/MIS455-API-/](https://ashiktechbd.github.io/MIS455-API-/)

A responsive country explorer. Search by country name, ISO code, or capital, then filter by region or sort the results. Each card shows the country's flag, capital, population, and area. **Weather details** opens the capital's current conditions and three-day outlook, with a Celsius/Fahrenheit toggle.

## Run locally

With Node.js 22 or newer, run this from the project folder:

```sh
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). No package installation or build step is needed. You can also serve the `public/` folder with any static web server.

If you use VS Code Live Server, start it from the project folder and open `index.html`. Double-clicking the project's `index.html` opens the hosted website.

GitHub Actions publishes the `public/` folder directly to the GitHub Pages address when `main` is updated.

## Data sources

- **[REST Countries](https://restcountries.com/):** The site works out of the box from a bundled [REST Countries snapshot](public/data/SOURCE.txt) with 250 countries and territories. The provider retired its legacy public API, and the current v5 API requires a key. To enable live country data, copy `.env.example` to `.env`, set `RESTCOUNTRIES_API_KEY`, and restart the Node server. The key stays server-side. If a refresh fails, the server uses its last successful result or the bundled snapshot.
- **[Open-Meteo](https://open-meteo.com/):** Weather is requested on demand through the free non-commercial API. It uses the country's primary capital coordinates (or the first listed capital if none is marked primary). Weather requires an internet connection and is unavailable for places without a listed capital location.
- **Assets:** The hero uses NASA's [Apollo 17 Blue Marble](https://images.nasa.gov/details/as17-148-22727). Bundled flags are from [Flagpedia](https://flagpedia.net/about#license). Inter and Manrope are distributed under their [Inter](public/assets/Inter-OFL.txt) and [Manrope](public/assets/Manrope-OFL.txt) font licenses.

The browser application is in `public/`. `npm run update:countries` regenerates the bundled country catalog from its pinned source revision.
