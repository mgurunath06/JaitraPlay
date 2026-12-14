import { coreFetch } from "../app/coreFetch";
export const places = [
  { id: "letters", title: "Word Woods", x: 24, y: 31, games: ["letter_trace", "abc_play", "sound_hunt", "letter_labels", "two_letter_words", "word_cards", "co_reading", "key_hunt", "type_name"] },
  { id: "numbers", title: "Number Garden", x: 50, y: 23, games: ["count_drop", "show_fingers", "tell_time", "counting_numbers", "shapes_sorting", "daily_routine", "shape_sorter", "next_item", "set_clock"] },
  { id: "guessing", title: "Puzzle Tower", x: 76, y: 31, games: ["memory_cards", "thumbs_quiz", "picture_guess", "riddle_guess", "mouse_maze", "jigsaw", "day_order", "spot_difference", "odd_one"] },
  { id: "stories", title: "Story Nook", x: 19, y: 61, games: ["storybook", "rhyme_time", "good_manners", "animal_sounds", "build_story"] },
  { id: "move", title: "Move & Play Arena", x: 45, y: 54, games: ["balloon_pop", "freeze_dance", "number_hop", "make_shape", "mimo_says", "air_writing", "body_letters"] },
  { id: "studio", title: "Make Studio", x: 77, y: 60, games: ["colouring_book", "music_pads"] },
  { id: "rail", title: "Road & Rail Town", x: 54, y: 80, games: ["locopilot", "jaitra_express", "road_trip", "wash", "builder", "night"] },
];

export interface Sticker { activity: string; amount: number; latest: string; prior: string | null }

export async function stickers(id?: string): Promise<Sticker[]> {
  if (window.jaitra?.stickers) return window.jaitra.stickers(id);
  if (!import.meta.env.DEV) throw Error("No core bridge");
  const response = await coreFetch("/api/v1/stickers" + (id ? "/" + id : ""), { method: id ? "POST" : "GET" });
  if (!response.ok) throw Error("Sticker book offline");
  return response.json();
}

export function playlist(ids: string[], history: Sticker[], focus: string, day: string) {
  const rank = (id: string) => {
    const prior = history.find(item => item.activity === id)?.prior ?? "";
    // Keep today's choices stable after a round. Rotate ties with the local date.
    const tie = [...id + day].reduce((n, char) => Math.imul(n ^ char.charCodeAt(0), 16777619), 2166136261);
    const words = focus.trim().split(/[, ]+/);
    const preferred = words.some(word => word.length > 1) ? "two_letter_words" : "abc_play";
    return (focus.trim() && id === preferred ? "0" : focus.trim() && id === "abc_play" ? "1" : "2")
      + (prior || "0000-00-00") + tie;
  };
  const compare = (a: string, b: string) => rank(a).localeCompare(rank(b));
  return places.map(place => place.games.filter(id => ids.includes(id)
    && !["locopilot", "jaitra_express", "road_trip", "wash", "builder", "night", "memory_cards", "storybook", "word_cards"].includes(id)).sort(compare)[0])
    .filter(Boolean).sort(compare).slice(0, 3);
}

export function completeRound() {
  window.dispatchEvent(new Event("jaitra:round-complete"));
}
