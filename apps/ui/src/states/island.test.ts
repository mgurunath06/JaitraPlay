import { expect, it } from "vitest";
import { places, playlist } from "./island";

it("maps each stop once", () => {
  const all = places.flatMap(p => p.games);
  expect(new Set(all).size).toBe(43);
  expect(all).toHaveLength(43);
  expect(places.filter(p => !p.games.length).map(p => p.id)).toEqual([]);
});

it("prefers focus and older games across different places", () => {
  const choices = ["two_letter_words", "abc_play", "picture_guess", "counting_numbers", "tell_time"];
  const history = [{ activity: "tell_time", amount: 2, prior: "2026-12-10", latest: "2026-12-11" }];
  const result = playlist(choices, history, "at", "2026-12-12");
  expect(result[0]).toBe("two_letter_words");
  expect(result.slice(1).sort()).toEqual(["counting_numbers", "picture_guess"]);
  expect(playlist(choices, history, "b", "2026-12-12")[0]).toBe("abc_play");
  expect(playlist([], [], "", "2026-12-12")).toEqual([]);
});
