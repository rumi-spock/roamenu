import { registerRootComponent } from 'expo';
import App from './App';

// An explicit entry point: Expo's default AppEntry finds App by a relative path,
// which breaks when expo is installed in the repository's root node_modules.
registerRootComponent(App);
