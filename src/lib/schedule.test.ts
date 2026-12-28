import { describe, expect, it } from "vitest";
import { ago, berlinSeconds, describeSchedule, parseSchedule, toBerlinInput, toCron } from "./schedule";

describe("schedules", () => {
  it.each([
    ["*/5 * * * *", "Alle 5 Minuten"],
    ["0 * * * *", "Jede volle Stunde"],
    ["30 6 * * *", "Täglich um 06:30 Uhr"],
    ["0 8 * * 1", "Jeden Montag um 08:00 Uhr"],
    ["0 8 1 * *", "Am 1. jedes Monats um 08:00 Uhr"],
    ["0 8-18 * * 1-5", "Zeitplan 0 8-18 * * 1-5"],
    ["*/7 * * * *", "Zeitplan */7 * * * *"],
  ])("%s reads as %s and survives the form", (cron, text) => {
    expect(describeSchedule(cron)).toBe(text);
    expect(toCron(parseSchedule(cron))).toBe(cron);
  });

  it("knows Sunday by both numbers", () => {
    expect(describeSchedule("0 8 * * 0")).toBe("Jeden Sonntag um 08:00 Uhr");
    expect(describeSchedule("0 8 * * 7")).toBe("Jeden Sonntag um 08:00 Uhr");
  });

  it("takes an entered time as Berlin time, in winter, in summer and next to the change", () => {
    expect(berlinSeconds("2026-12-28T10:00")).toBe(Date.parse("2026-12-28T09:00:00Z") / 1000);
    expect(berlinSeconds("2027-07-01T10:00")).toBe(Date.parse("2027-07-01T08:00:00Z") / 1000);
    expect(berlinSeconds("2027-03-28T03:30")).toBe(Date.parse("2027-03-28T01:30:00Z") / 1000);
    expect(berlinSeconds("2027-03-28T01:30")).toBe(Date.parse("2027-03-28T00:30:00Z") / 1000);
    expect(toBerlinInput(berlinSeconds("2027-07-01T10:00"))).toBe("2027-07-01T10:00");
    expect(berlinSeconds("")).toBeNaN();
  });

  it("says how long ago", () => {
    expect([ago(20), ago(600), ago(7200), ago(400000)]).toEqual(["vor einer Minute", "vor 10 Minuten", "vor 2 Stunden", "vor 5 Tagen"]);
  });
});
