import { customType, numeric, timestamp, uuid } from "drizzle-orm/pg-core";

// Shared column builders so every module declares money, hours and ids the same way.
export const id = () => uuid().primaryKey().defaultRandom();
export const money = () => numeric({ precision: 14, scale: 2, mode: "number" });
export const pct = () => numeric({ precision: 6, scale: 2, mode: "number" });
export const hours = () => numeric({ precision: 8, scale: 2, mode: "number" });
/** سعر صرف: ريالات لكل وحدة من العملة الأجنبية. */
export const fxRate = () => numeric({ precision: 12, scale: 6, mode: "number" });
export const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();

/** ملف ثنائي (صور الإيصالات). PGlite يعيد Uint8Array وpostgres-js يعيد Buffer، فنوحّدهما. */
export const bytea = customType<{ data: Buffer; driverData: Uint8Array }>({
  dataType: () => "bytea",
  toDriver: (value) => value,
  fromDriver: (value) => Buffer.from(value),
});
