import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
});

window.scrollTo = () => {};

if (typeof URL.createObjectURL !== "function") {
  URL.createObjectURL = () => "blob:garage-three";
}
if (typeof URL.revokeObjectURL !== "function") {
  URL.revokeObjectURL = () => {};
}
