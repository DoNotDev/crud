const CACHE_KEY = 'dndev-address-autocomplete-cache';
const MAX_CACHE_SIZE = 100;

/** District code of the postal codes that start with it (Hauts-de-Seine). */
const HAUTS_DE_SEINE = 92;

/**
 * Subset of the Google Maps JS API (Places + Geocoding) the address field calls.
 * `@types/google.maps` is not a dependency, so the surface is declared here.
 */
interface GoogleLatLng {
  lat(): number;
  lng(): number;
}
interface GoogleAddressComponent {
  types?: string[];
  longText?: string | null;
  long_name?: string;
}
interface GooglePlace {
  fetchFields(request: { fields: string[] }): Promise<unknown>;
  formattedAddress?: string | null;
  location?: GoogleLatLng | null;
  addressComponents?: GoogleAddressComponent[] | null;
}
interface GooglePlacePrediction {
  mainText?: { text: string } | null;
  secondaryText?: { text: string } | null;
  toPlace(): GooglePlace;
}
/** Opaque Places session token: groups the requests of one address search. */
type GoogleSessionToken = object;
interface GooglePlacesLibrary {
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions(request: {
      input: string;
      sessionToken: GoogleSessionToken;
    }): Promise<{
      suggestions: { placePrediction?: GooglePlacePrediction | null }[];
    }>;
  };
  AutocompleteSessionToken: new () => GoogleSessionToken;
}
interface GoogleGeocodingLibrary {
  Geocoder: new () => {
    geocode(request: { address: string }): Promise<{
      results?: Array<{ geometry?: { location?: GoogleLatLng } }>;
    }>;
  };
}
interface GoogleMapsNamespace {
  maps?: {
    places?: GooglePlacesLibrary;
    importLibrary?: (name: string) => Promise<unknown>;
  };
}

/** The stored value of a Google address. */
export interface PlaceAddress {
  /** Address as Google writes it */
  formatted_address: string;
  /** Latitude; `0` when Google has none */
  latitude: number;
  /** Longitude; `0` when Google has none */
  longitude: number;
  /** District code, only when asked for */
  district_code?: number | null;
}

/** `window.google`, set by the Maps JS API script (or the bootstrap loader). */
function getGoogle(): GoogleMapsNamespace | undefined {
  // why: the Maps script attaches `google` to window at runtime; Window has no such declaration
  return (window as unknown as { google?: GoogleMapsNamespace }).google;
}

/**
 * Google Maps JS API bootstrap loader.
 * Defines `google.maps.importLibrary` as a shim that queues library requests
 * and loads the script on first call. Required for the new Places API.
 * @see https://developers.google.com/maps/documentation/javascript/load-maps-js-api#dynamic-library-import
 */
function installBootstrapLoader(key: string) {
  const g: Record<string, string> = { key, v: 'weekly' };
  const c = 'google';
  const l = 'importLibrary';
  const q = '__ib__';
  const m = document;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- why: verbatim Google bootstrap snippet; it builds `google.maps` with dynamic private keys (_p, __ib__, importLibrary)
  const b = window as any;
  b[c] = b[c] || {};
  const d = b[c].maps || (b[c].maps = {});
  const r = new Set<string>();
  const e = new URLSearchParams();

  const u = () =>
    d._p ||
    (d._p = new Promise<void>(async (resolve, reject) => {
      const a = m.createElement('script');
      e.set('libraries', [...r].join(','));
      for (const k of Object.keys(g)) {
        e.set(
          k.replace(/[A-Z]/g, (t: string) => '_' + t[0]!.toLowerCase()),
          g[k]!
        );
      }
      e.set('callback', c + '.maps.' + q);
      a.src = `https://maps.googleapis.com/maps/api/js?` + e;
      d[q] = resolve;
      a.onerror = () => {
        d._p = null;
        reject(new Error('Google Maps JS API could not load.'));
      };
      const nonceEl = m.querySelector<HTMLScriptElement>('script[nonce]');
      if (nonceEl?.nonce) a.nonce = nonceEl.nonce;
      m.head.append(a);
    }));

  if (!d[l]) {
    d[l] = (f: string, ...n: unknown[]) => {
      r.add(f);
      return u().then(() => d[l](f, ...n));
    };
  }
}

async function importLibrary(name: string): Promise<unknown> {
  const load = getGoogle()?.maps?.importLibrary;
  if (!load) throw new Error('Google Maps JS API is not loaded.');
  return load(name);
}

/**
 * Loads Google Places (once per page).
 *
 * @param apiKey - Maps JS API key
 * @returns The Places library
 */
export async function loadPlaces(apiKey: string): Promise<GooglePlacesLibrary> {
  const loaded = getGoogle()?.maps?.places;
  if (loaded?.AutocompleteSuggestion) return loaded;
  if (!getGoogle()?.maps?.importLibrary) installBootstrapLoader(apiKey);
  // why: importLibrary returns the library untyped; 'places' resolves to the Places library
  return (await importLibrary('places')) as GooglePlacesLibrary;
}

let suggestionCache: Map<string, string[]> | null = null;
const predictions = new Map<string, GooglePlacePrediction>();

/** Suggestions of earlier searches, kept in localStorage; a cache nobody can read is an empty one. */
function getSuggestionCache(): Map<string, string[]> {
  if (suggestionCache) return suggestionCache;
  suggestionCache = new Map();
  try {
    const stored = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '[]') as [
      string,
      (string | { label: string })[],
    ][];
    for (const [input, options] of stored) {
      suggestionCache.set(
        input,
        options.map((o) => (typeof o === 'string' ? o : o.label))
      );
    }
  } catch (error) {
    console.warn('[Address] Saved suggestions could not be read:', error);
  }
  return suggestionCache;
}

function remember<T>(map: Map<string, T>, key: string, value: T): void {
  map.set(key, value);
  if (map.size <= MAX_CACHE_SIZE) return;
  const oldest = map.keys().next();
  if (!oldest.done) map.delete(oldest.value);
}

function labelOf(prediction: GooglePlacePrediction): string {
  return [prediction.mainText?.text, prediction.secondaryText?.text]
    .filter(Boolean)
    .join(', ');
}

/** One address search: suggestions while typing, then the address picked. */
export class PlaceSearch {
  readonly #places: GooglePlacesLibrary;
  #token: GoogleSessionToken;

  constructor(places: GooglePlacesLibrary) {
    this.#places = places;
    this.#token = new places.AutocompleteSessionToken();
  }

  /** Suggestions already known for this text. */
  cached(input: string): string[] | undefined {
    return getSuggestionCache().get(input);
  }

  /** Asks Google for the addresses that match this text. */
  async suggest(input: string): Promise<string[]> {
    const { suggestions } =
      await this.#places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input,
        sessionToken: this.#token,
      });
    const labels = suggestions.flatMap(({ placePrediction }) => {
      if (!placePrediction) return [];
      const label = labelOf(placePrediction);
      remember(predictions, label, placePrediction);
      return [label];
    });
    const cache = getSuggestionCache();
    remember(cache, input, labels);
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify([...cache]));
    } catch (error) {
      console.warn('[Address] Suggestions could not be saved:', error);
    }
    return labels;
  }

  /**
   * The address behind a suggestion, with its coordinates. Ends the search session.
   *
   * @param label - Suggestion picked
   * @param withDistrictCode - Adds `district_code`, read from the postal code
   * @returns The address, or null when Google does not know this text (typed by hand)
   */
  async resolve(
    label: string,
    withDistrictCode: boolean
  ): Promise<PlaceAddress | null> {
    if (!predictions.has(label)) await this.suggest(label);
    const place = predictions.get(label)?.toPlace();
    if (!place) return null;

    await place.fetchFields({
      fields: ['formattedAddress', 'location', 'addressComponents'],
    });
    this.#token = new this.#places.AutocompleteSessionToken();

    const formattedAddress = place.formattedAddress || label;
    const location = place.location ?? (await geocode(formattedAddress));
    return {
      formatted_address: formattedAddress,
      latitude: location?.lat() ?? 0,
      longitude: location?.lng() ?? 0,
      ...(withDistrictCode && {
        district_code: districtCodeOf(place.addressComponents ?? []),
      }),
    };
  }
}

async function geocode(address: string): Promise<GoogleLatLng | undefined> {
  try {
    // why: importLibrary returns the library untyped; 'geocoding' resolves to the Geocoding library
    const { Geocoder } = (await importLibrary(
      'geocoding'
    )) as GoogleGeocodingLibrary;
    const { results } = await new Geocoder().geocode({ address });
    return results?.[0]?.geometry?.location;
  } catch (error) {
    console.error('[Address] No coordinates for this address:', error);
    return undefined;
  }
}

function districtCodeOf(components: GoogleAddressComponent[]): number | null {
  const component = components.find((c) => c.types?.includes('postal_code'));
  const postalCode = component?.longText || component?.long_name || '';
  if (postalCode.startsWith(String(HAUTS_DE_SEINE))) return HAUTS_DE_SEINE;
  return parseInt(postalCode.slice(-2), 10) || null;
}
