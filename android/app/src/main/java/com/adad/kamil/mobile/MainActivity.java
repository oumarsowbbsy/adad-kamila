package com.adad.kamil.mobile;

import android.os.Bundle;
import android.view.WindowManager;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScreenProtectionPlugin.class);
        super.onCreate(savedInstanceState);
        // Protection anti-capture (CDC §15 et §28) : le système refuse les captures et les enregistrements
        // d'écran, et l'aperçu de l'application dans la liste des applications récentes est masqué.
        // L'administrateur peut l'autoriser depuis la console ; l'interface applique son choix au démarrage
        // (ScreenProtectionPlugin). Ici, on reprend le dernier choix connu, protégé par défaut.
        if (ScreenProtectionPlugin.storedEnabled(this)) {
            getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        }
    }
}
