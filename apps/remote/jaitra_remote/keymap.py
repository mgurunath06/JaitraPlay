"""Browser KeyboardEvent.code -> Windows virtual-key code."""

from __future__ import annotations

CODES: dict[str, int] = {
    "Backspace": 0x08, "Tab": 0x09, "Enter": 0x0D, "NumpadEnter": 0x0D, "ShiftLeft": 0xA0,
    "ShiftRight": 0xA1, "ControlLeft": 0xA2, "ControlRight": 0xA3, "AltLeft": 0xA4, "AltRight": 0xA5,
    "Pause": 0x13, "CapsLock": 0x14, "Escape": 0x1B, "Space": 0x20, "PageUp": 0x21, "PageDown": 0x22,
    "End": 0x23, "Home": 0x24, "ArrowLeft": 0x25, "ArrowUp": 0x26, "ArrowRight": 0x27,
    "ArrowDown": 0x28, "PrintScreen": 0x2C, "Insert": 0x2D, "Delete": 0x2E, "MetaLeft": 0x5B,
    "MetaRight": 0x5C, "OSLeft": 0x5B, "OSRight": 0x5C, "ContextMenu": 0x5D,
    "NumpadMultiply": 0x6A, "NumpadAdd": 0x6B, "NumpadSubtract": 0x6D, "NumpadDecimal": 0x6E,
    "NumpadDivide": 0x6F, "NumLock": 0x90, "ScrollLock": 0x91, "Semicolon": 0xBA, "Equal": 0xBB,
    "Comma": 0xBC, "Minus": 0xBD, "Period": 0xBE, "Slash": 0xBF, "Backquote": 0xC0,
    "BracketLeft": 0xDB, "Backslash": 0xDC, "BracketRight": 0xDD, "Quote": 0xDE,
    "AudioVolumeMute": 0xAD, "AudioVolumeDown": 0xAE, "AudioVolumeUp": 0xAF,
    # short aliases used by dashboard buttons
    "Ctrl": 0xA2, "Shift": 0xA0, "Alt": 0xA4, "Win": 0x5B, "Esc": 0x1B,
}

for _i in range(26):
    CODES[f"Key{chr(65 + _i)}"] = 0x41 + _i
for _i in range(10):
    CODES[f"Digit{_i}"] = 0x30 + _i
    CODES[f"Numpad{_i}"] = 0x60 + _i
for _i in range(1, 25):
    CODES[f"F{_i}"] = 0x6F + _i


def vk_for(code: str, key: str = "") -> int:
    if code in CODES:
        return CODES[code]
    if len(key) == 1 and key.isalnum():
        return ord(key.upper())
    return 0
