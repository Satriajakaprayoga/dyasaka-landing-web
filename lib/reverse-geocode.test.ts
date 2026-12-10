import test from "node:test";
import assert from "node:assert/strict";
import { formatNominatimAddress } from "./reverse-geocode.ts";

test("formats a Nominatim address into one compact line", () => {
  assert.equal(
    formatNominatimAddress({
      display_name: "Monumen Nasional, Gambir, Jakarta Pusat, Indonesia",
      address: {
        house_number: "12",
        road: "Jalan Medan Merdeka Barat",
        suburb: "Gambir",
        city_district: "Gambir",
        city: "Jakarta Pusat",
        state: "DKI Jakarta",
        postcode: "10110",
      },
    }),
    "Jalan Medan Merdeka Barat 12, Gambir, Jakarta Pusat, DKI Jakarta, 10110",
  );
});

test("skips missing and duplicated address levels", () => {
  assert.equal(
    formatNominatimAddress({
      address: { village: "Sukamaju", county: "Sukamaju", state: "Jawa Barat" },
    }),
    "Sukamaju, Jawa Barat",
  );
});

test("keeps the kecamatan that Nominatim puts in district", () => {
  assert.equal(
    formatNominatimAddress({
      address: {
        suburb: "Kebon Pisang",
        district: "Sumur Bandung",
        city: "Kota Bandung",
      },
    }),
    "Kebon Pisang, Sumur Bandung, Kota Bandung",
  );
});

test("returns null when there is no usable address", () => {
  assert.equal(formatNominatimAddress(null), null);
  assert.equal(formatNominatimAddress({}), null);
  assert.equal(formatNominatimAddress({ address: {} }), null);
  assert.equal(formatNominatimAddress({ address: "Jalan Melati" }), null);
});
