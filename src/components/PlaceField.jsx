import { useMemo, useState } from 'react';

export default function PlaceField({
  id,
  label,
  translation,
  value,
  placeholder,
  options,
  error,
  onChange,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const query = value.trim().toLocaleLowerCase();
  const matches = useMemo(
    () =>
      query
        ? options.filter((place) => place.label.toLocaleLowerCase().includes(query))
        : options.slice(0, 3),
    [options, query],
  );
  const listVisible = isOpen;
  const hasNoMatch = listVisible && query.length > 0 && matches.length === 0;
  const describedBy = [
    `${id}-hint`,
    error ? `${id}-error` : null,
    hasNoMatch ? `${id}-no-match` : null,
  ]
    .filter(Boolean)
    .join(' ');

  function choosePlace(place) {
    onChange(place.label);
    setActiveIndex(-1);
    setIsOpen(false);
  }

  function handleKeyDown(event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((current) => Math.min(current + 1, matches.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((current) => Math.max(current - 1, 0));
    } else if (event.key === 'Enter' && listVisible && activeIndex >= 0) {
      event.preventDefault();
      choosePlace(matches[activeIndex]);
    } else if (event.key === 'Escape') {
      setIsOpen(false);
      setActiveIndex(-1);
    }
  }

  return (
    <div className="place-field">
      <label className="field-label" htmlFor={id}>
        <span>{label}</span>
        <span className="field-translation" lang="fil">
          {translation}
        </span>
      </label>
      <input
        id={id}
        name={id}
        type="search"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={listVisible}
        aria-controls={`${id}-suggestions`}
        aria-activedescendant={
          activeIndex >= 0 && matches[activeIndex]
            ? `${id}-option-${matches[activeIndex].id}`
            : undefined
        }
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        autoComplete="off"
        autoCorrect="off"
        spellCheck="false"
        value={value}
        placeholder={placeholder}
        onChange={(event) => {
          onChange(event.target.value);
          setActiveIndex(-1);
          setIsOpen(true);
        }}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        onKeyDown={handleKeyDown}
      />
      <p className="field-hint" id={`${id}-hint`}>
        Search a place, landmark, terminal, or stop.
      </p>
      {error && (
        <p className="field-error" id={`${id}-error`}>
          {error}
        </p>
      )}
      <ul
        className="suggestion-list"
        id={`${id}-suggestions`}
        role="listbox"
        aria-label={`${label} development place suggestions`}
        hidden={!listVisible || matches.length === 0}
      >
        {matches.map((place, index) => (
          <li
            className="suggestion-option"
            id={`${id}-option-${place.id}`}
            key={place.id}
            role="option"
            aria-selected={index === activeIndex}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => choosePlace(place)}
          >
            <span>{place.label}</span>
            <span className="suggestion-detail">
              {place.type}, development fixture
            </span>
          </li>
        ))}
      </ul>
      {hasNoMatch && (
        <p className="field-hint" id={`${id}-no-match`} role="status">
          No sample place matches. This list says nothing about local transit service.
        </p>
      )}
    </div>
  );
}
