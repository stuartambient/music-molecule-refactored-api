import InfoDialog from './InfoDialog';
export default function CatalogWelcome({ onChoose, onClose }) {
  return (
    <InfoDialog
      title="How would you like to start?"
      onClose={onClose}
      className="catalog-welcome"
      closeLabel="Close welcome"
    >
      <p>Your catalog is empty. Add your collection, or start playing without a catalog.</p>
      <div className="catalog-welcome-choices">
        <section>
          <h3>Add music folders</h3>
          <p>
            A <strong>root folder</strong> is a main folder containing your music, such as{' '}
            <span className="folder-example">D:\Music</span>. Each subfolder directly inside it is
            treated as an album—for example, Artist - Album. Tracks inside those album folders and
            their subfolders are included when scanning, so you do not need to select every album.
          </p>
          <p>
            Save your music folders in Settings, then run Update Folders and Update Files from the
            hamburger menu.
          </p>
          <button type="button" onClick={() => onChoose('settings')}>
            Set up music folders
          </button>
        </section>
        <section>
          <h3>Play without a catalog</h3>
          <p>
            Open Player and Playlist, then drag audio files or folders from Explorer into the player
            or Playlist. You can also open an M3U playlist. Adding roots and scanning are optional
            for this.
          </p>
          <button type="button" onClick={() => onChoose('playlist')}>
            Go to Player and Playlist
          </button>
        </section>
      </div>
      <p className="catalog-welcome-note">
        Choose your usual opening page in Settings → Startup to skip this welcome on future starts.
      </p>
    </InfoDialog>
  );
}
