import { registerRootComponent } from 'expo';

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// environment is set up appropriately when loading the app in Expo Go or in a native build
registerRootComponent(App);
