import { EcoserviceApp } from "./src/ecoservice-app";
import { SafeAreaProvider } from "react-native-safe-area-context";

export default function App() {
  return (
    <SafeAreaProvider>
      <EcoserviceApp />
    </SafeAreaProvider>
  );
}
