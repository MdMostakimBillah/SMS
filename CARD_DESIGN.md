# Card Design Convention

All stat/summary cards across the app must follow the unified dashboard card design using the shared [`StatCard`](src/components/shared/StatCard.tsx) component (or `.dash-card` utility). Never use multiple accent colors inside cards.

## Stat Card Pattern

```tsx
<StatCard
  label={label}
  value={value}
  icon={<Icon size={14} />}
  isMobile={isMobile}
  onClick={onClick}
/>
```

## Rules

1. **Container**: Use `StatCard` or `.dash-card` (`background: var(--surface)`, `border: 1px solid var(--border)`, `border-radius: 0.625rem`, `box-shadow: var(--shadow-xs)`). Panel cards use `background: var(--surface)`, `border: 1px solid var(--border)`, `border-radius: 0.75rem`, `box-shadow: var(--shadow-xs)`.
2. **Layout**: Value first (`1.125rem` / `1rem` on mobile, bold, `var(--text-primary)`), label below (`0.6875rem`, `var(--text-secondary)`).
3. **Icon wrapper**: `2rem x 2rem`, `border-radius: 0.375rem`, `background: transparent`.
4. **Single Accent Color**: Card icons, section header bars, and card progress bars use `var(--brand)` (`--brand-light` for subtle highlights). Never use multi-color palettes (`--green`, `--amber`, `--purple`, `--teal`, `--red`, etc.) across dashboard/summary cards.
5. **Hover**: Subtle `translateY(-2px)` and `var(--shadow-sm)` handled cleanly via `.dash-card`.
