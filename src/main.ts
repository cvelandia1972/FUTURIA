// Punto de entrada: primero carga los modelos 3D de la isla y luego arranca la aplicación.

import './ui/styles.css';
import { loadModels } from './render/models';

loadModels()
  .then(() => import('./app'))
  .catch((err) => {
    console.error(err);
    const box = document.createElement('div');
    box.className = 'load-error';
    box.textContent = 'No se pudieron cargar los modelos 3D de la isla. Recarga la página.';
    document.body.appendChild(box);
  });
