import reportWebVitals from "./reportWebVitals";
describe("reportWebVitals", () => {
  test("provides values", () => {
    reportWebVitals((test) => {
      expect(test).toBeDefined();
    });
  });
});
