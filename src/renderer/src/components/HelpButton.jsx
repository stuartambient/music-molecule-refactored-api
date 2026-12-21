import { useState } from 'react';
import { IoMdHelpCircleOutline } from 'react-icons/io';
import InfoDialog from './InfoDialog';
import HelpContent from './HelpContent';
import { pageHelp } from '../utility/pageHelp';
export default function HelpButton({ topic, className = '' }) {
  const [open, setOpen] = useState(false);
  const help = pageHelp[topic];
  if (!help) return null;
  return (
    <>
      <button
        type="button"
        className={`page-help-button ${className}`}
        title={`Help for ${help.title}`}
        aria-label={`Help for ${help.title}`}
        onClick={() => setOpen(true)}
      >
        <IoMdHelpCircleOutline />
      </button>
      {open && (
        <InfoDialog title={`${help.title} help`} onClose={() => setOpen(false)}>
          <HelpContent help={help} />
        </InfoDialog>
      )}
    </>
  );
}
