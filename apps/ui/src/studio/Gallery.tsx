import { useEffect, useState } from "react";

export function Gallery({ manage = false }: { manage?: boolean }) {
  const [items, set] = useState<string[]>([]),
    [failed, fail] = useState(false),
    [selected, select] = useState("");
  useEffect(() => {
    void window.jaitra
      ?.gallery?.("list")
      .then(set)
      .catch(() => fail(true));
  }, []);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 16, maxHeight: "60vh", overflow: "auto" }}>
      {failed || !window.jaitra?.gallery
        ? "⚠️ 🖼️"
        : !items.length
          ? "🎨 🖌️"
          : items.map((id) => (
              <figure key={id} style={{ margin: 0 }}>
                <button aria-label="View drawing" onClick={() => select(selected === id ? "" : id)}>
                  <Picture id={id} large={selected === id} />
                </button>
                {manage && (
                  <button
                    onClick={async () => {
                      if (!window.confirm("Delete this drawing from this PC?")) return;
                      try {
                        await window.jaitra!.gallery!("delete", id);
                        set((old) => old.filter((x) => x !== id));
                      } catch {
                        fail(true);
                      }
                    }}
                  >
                    Delete drawing
                  </button>
                )}
              </figure>
            ))}
    </div>
  );
}

function Picture({ id, large }: { id: string; large: boolean }) {
  const [src, set] = useState("");
  useEffect(() => {
    void window.jaitra
      ?.gallery?.("read", id)
      .then(([image]) => set(image))
      .catch(() => set("error"));
  }, [id]);
  return src && src !== "error" ? (
    <img alt="My drawing" width={large ? 760 : 180} style={{ maxWidth: "100%" }} src={src} />
  ) : (
    <span>{src ? "⚠️" : "🖼️"}</span>
  );
}
