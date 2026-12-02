function countryRecord({ name, official, aliases, code, alpha2, capitals, coords, region, population, area, flag }) {
  if (!name || !code) return null;
  const [lat, lon] = coords;
  const capital = capitals[0] || '';
  const knownNames = [official, ...aliases, ...capitals.slice(1)];

  return {
    name,
    aliases: [...new Set(knownNames.filter((item) => typeof item === 'string' && item && item !== name))],
    code,
    alpha2,
    capital,
    coords: capital && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
      ? [lat, lon]
      : null,
    region: region === 'Antarctica' ? 'Antarctic' : region || 'Other',
    population: Number.isFinite(population) ? population : null,
    area: Number.isFinite(area) ? area : null,
    flag: typeof flag === 'string' && flag.startsWith('https://') ? flag : null,
  };
}

export function fromArchive(country) {
  return countryRecord({
    name: country.name?.common,
    official: country.name?.official,
    aliases: country.altSpellings ?? [],
    code: country.cca3 ?? country.cca2,
    alpha2: country.cca2,
    capitals: country.capital ?? [],
    coords: country.capitalInfo?.latlng ?? [],
    region: country.region,
    population: country.population,
    area: country.area,
    flag: country.flags?.svg ?? country.flags?.png,
  });
}

export function fromLive(country) {
  const capitals = country.capitals?.filter((capital) => capital.name) ?? [];
  const primary = capitals.find((capital) => capital.attributes?.primary || capital.primary) ?? capitals[0];

  return countryRecord({
    name: country.names?.common,
    official: country.names?.official,
    aliases: country.names?.alternates ?? [],
    code: country.codes?.alpha_3 || country.codes?.alpha_2,
    alpha2: country.codes?.alpha_2,
    capitals: primary ? [primary.name, ...capitals.filter((capital) => capital !== primary).map((capital) => capital.name)] : [],
    coords: [primary?.coordinates?.lat, primary?.coordinates?.lng],
    region: country.region,
    population: country.population,
    area: country.area?.kilometers,
    flag: country.flag?.url_svg ?? country.flag?.url_png,
  });
}
