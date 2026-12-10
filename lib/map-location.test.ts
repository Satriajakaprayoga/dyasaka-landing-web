import test from "node:test";
import assert from "node:assert/strict";
import {
  bookingMapHref,
  isHttpUrl,
  parseMapCoordinates,
  toMapPoint,
} from "./map-location.ts";

test("parses coordinates from common Google Maps URL shapes", () => {
  assert.deepEqual(
    parseMapCoordinates("https://www.google.com/maps/@-6.2,106.8,17z"),
    { latitude: -6.2, longitude: 106.8 },
  );
  assert.deepEqual(
    parseMapCoordinates(
      "https://www.google.com/maps/place/x/data=!4m2!3d-6.2!4d106.8",
    ),
    { latitude: -6.2, longitude: 106.8 },
  );
  assert.deepEqual(
    parseMapCoordinates("https://maps.google.com/?q=-6.2,106.8"),
    { latitude: -6.2, longitude: 106.8 },
  );
  assert.deepEqual(parseMapCoordinates("-6.2, 106.8"), {
    latitude: -6.2,
    longitude: 106.8,
  });
});

test("rejects missing and out-of-range coordinates", () => {
  assert.equal(parseMapCoordinates("https://maps.app.goo.gl/abc"), null);
  assert.equal(parseMapCoordinates("https://maps.google.com/?q=91,106.8"), null);
  assert.equal(toMapPoint(null, null), null);
  assert.equal(toMapPoint("x", "y"), null);
});

test("only absolute http(s) URLs are accepted", () => {
  assert.equal(isHttpUrl("https://maps.google.com/?q=-6.2,106.8"), true);
  assert.equal(isHttpUrl("http://maps.google.com"), true);
  assert.equal(isHttpUrl("javascript:alert(1)"), false);
  assert.equal(isHttpUrl("maps.google.com"), false);
});

test("map href prefers a stored link, then coordinates, then the address", () => {
  assert.equal(
    bookingMapHref({
      address: "Jakarta",
      latitude: -6.2,
      longitude: 106.8,
      mapUrl: "https://maps.app.goo.gl/abc",
    }),
    "https://maps.app.goo.gl/abc",
  );
  assert.equal(
    bookingMapHref({ address: "Jakarta", latitude: -6.2, longitude: 106.8 }),
    "https://www.google.com/maps?q=-6.2,106.8",
  );
  assert.match(
    bookingMapHref({ address: "Jakarta" }),
    /^https:\/\/www\.google\.com\/maps\/search\//,
  );
});
