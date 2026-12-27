import { useEffect, useRef } from 'react';
import { GiMagnifyingGlass } from 'react-icons/gi';
import '../style/SearchField.css';

export default function SearchField({
  label,
  query,
  placeholder,
  onSubmit,
  inputRef,
  id,
  name = 'textsearch',
  children
}) {
  const element = useRef(null);
  useEffect(() => {
    if (query !== undefined && element.current) element.current.value = query;
  }, [query]);
  return (
    <form className="search-field" role="search" aria-label={label} onSubmit={onSubmit}>
      {children}
      <input
        type="search"
        ref={(node) => {
          element.current = node;
          if (typeof inputRef === 'function') inputRef(node);
          else if (inputRef) inputRef.current = node;
        }}
        id={id}
        name={name}
        aria-label={label}
        placeholder={placeholder}
        autoComplete="off"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.currentTarget.value = '';
            event.currentTarget.blur();
          }
        }}
        onContextMenu={() => window.ipcApi.showTextInputMenu()}
      />
      <button type="submit" aria-label="Run search" title={label}>
        <GiMagnifyingGlass aria-hidden="true" />
      </button>
    </form>
  );
}
