import { mount } from 'svelte';
import App from './App.svelte';
import './styles.css';
import './markdown-markup.css';
import './preview-diagrams.css';

mount(App, { target: document.getElementById('app')! });
