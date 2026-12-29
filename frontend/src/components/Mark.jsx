import mark from '../../design/icon/mark.svg?raw';

// The same drawing as the app icon and the iOS launch screen.
export const Mark = () => <span className="mark" aria-hidden="true" dangerouslySetInnerHTML={{ __html: mark }} />;
