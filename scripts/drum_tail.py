"""Keep two-bar outro timing; finish with kick/crash then natural decay."""
def clean_outro(notes, bar_ticks):
    # Original last-bar kick/crash attacks often differ by a few humanised ticks.
    early = [n for n in notes if n[0] < bar_ticks]
    attacks = [n for n in notes if bar_ticks <= n[0] <= bar_ticks + 24 and n[1] in (35, 36, 49, 57) and n[2] > 5]
    if not any(n[1] in (35, 36) for n in attacks):
        attacks.append([bar_ticks, 36, 90])
    if not any(n[1] in (49, 57) for n in attacks):
        attacks.append([bar_ticks, 49, 90])
    return sorted(early + attacks)
