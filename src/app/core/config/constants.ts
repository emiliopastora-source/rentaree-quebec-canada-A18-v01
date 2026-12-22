import { CaProvince, PropertyStatus, PropertyType } from '../models/database.types';

// Provincias y territorios de Canadá (QC primero, es el predeterminado).
// Los nombres viven en los JSON de i18n: aquí solo va la clave.
export const CA_PROVINCES: { code: CaProvince; labelKey: string }[] = [
  'QC', 'ON', 'BC', 'AB', 'MB', 'SK', 'NS',
  'NB', 'NL', 'PE', 'NT', 'YT', 'NU',
].map((code) => ({ code: code as CaProvince, labelKey: `provinces.${code}` }));

// Tipos de propiedad. La etiqueta se traduce; el valor es el del enum de la base.
export const PROPERTY_TYPES: { value: PropertyType; labelKey: string }[] = [
  'cuarto', 'casa', 'apartamento', 'edificio', 'comercial', 'condominio', 'otro',
].map((value) => ({ value: value as PropertyType, labelKey: `property.types.${value}` }));

// Estados de una propiedad. El dueño la retira del mercado cambiando de estado.
export const PROPERTY_STATUSES: PropertyStatus[] = [
  'borrador',
  'disponible',
  'alquilada',
  'inactiva',
];

/** Clave de traducción del tipo de una propiedad. */
export function propertyTypeKey(type: PropertyType): string {
  return `property.types.${type}`;
}

// Coordenadas de respaldo para centrar el mapa si no hay geolocalización.
export const DEFAULT_MAP_CENTER = { lat: 45.5019, lng: -73.5674 }; // Montréal

// Fotos de propiedades (bucket property-photos).
export const PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PHOTO_ACCEPT = '.jpg,.jpeg,.png,.webp';
/**
 * Lo que acepta el selector. El navegador reduce cada foto (reducirFoto) antes de
 * subirla, así que llega muy por debajo del límite del bucket.
 */
export const PHOTO_MAX_BYTES = 20 * 1024 * 1024;
/** Límite del bucket property-photos (debe coincidir con el de Supabase Storage). */
export const PHOTO_BUCKET_MAX_BYTES = 8 * 1024 * 1024;
export const PHOTO_MAX_COUNT = 15;              // por propiedad

// Foto de perfil (bucket avatars). El navegador la recorta a un cuadrado y la
// reduce a un JPEG de AVATAR_SIZE px antes de subirla, así que el archivo
// elegido puede pesar más que el límite del bucket (2 MB).
export const AVATAR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const AVATAR_ACCEPT = 'image/jpeg,image/png,image/webp';
export const AVATAR_MAX_INPUT_BYTES = 15 * 1024 * 1024;
export const AVATAR_SIZE = 512;

// Teléfono: dígitos, espacios, +, -, paréntesis; al menos 7 caracteres.
export const PHONE_PATTERN = /^[0-9+\-()\s]{7,}$/;
