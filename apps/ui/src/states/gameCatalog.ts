export const studioGames = [
  ["colouring_book", "Colouring Book", "🎨"],
  ["music_pads", "Music Pads", "🥁"],
].map(([activityId, title, icon]) => ({
  activityId,
  title,
  icon,
  description: "",
  availability: "AVAILABLE" as const,
}));

export const miniGames = [
  ["letter_trace", "Letter Trace", "✍️"],
  ["count_drop", "Count & Drop", "🧺"],
  ["mimo_says", "Mimo Says", "👋"],
  ["show_fingers", "Show Me with Fingers", "🖐️"],
].map(([activityId, title, icon]) => ({
  activityId,
  title,
  icon,
  description: "",
  availability: "AVAILABLE" as const,
}));

export const moveGames = [
  ["balloon_pop","Balloon Pop","🎈"],
  ["freeze_dance","Freeze Dance","🪩"],
  ["number_hop","Number Hop","🐸"],
  ["make_shape","Make the Shape","🌟"],
].map(([activityId,title,icon]) => ({activityId,title,icon,description:"",
  requiresRoomMode: activityId !== "balloon_pop", availability:"AVAILABLE" as const}));

export const detailGames = [
  ["spot_difference", "Spot the Difference", "🔎"],
  ["odd_one", "Odd One Out", "🦒"],
  ["build_story", "Build-a-Story", "📚"],
].map(([activityId, title, icon]) => ({ activityId, title, icon, description: "", availability: "AVAILABLE" as const }));

export const deskGames = [
  ["key_hunt","Keyboard Letter Hunt","⌨️"],
  ["type_name","Type My Name","🔠"],
  ["shape_sorter","Shape Sorter","🔷"],
  ["next_item","What Comes Next?","🔮"],
  ["set_clock","Set the Clock","🕞"],
  ["mouse_maze","Mouse Maze","🚗"],
  ["jigsaw","Jigsaw","🧩"],
  ["day_order","My Day in Order","🌄"],
].map(([activityId, title, icon]) => ({ activityId, title, icon, description: "", availability: "AVAILABLE" as const }));
