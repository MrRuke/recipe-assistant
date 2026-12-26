import { Routes } from '@angular/router';
import { CatalogComponent } from './pages/catalog/catalog.component';
import { FavoritesComponent } from './pages/favorites/favorites.component';
import { GeneratorComponent } from './pages/generator/generator.component';
import { PeopleComponent } from './pages/people/people.component';
import { RecipeFormComponent } from './pages/recipe-form/recipe-form.component';

export const routes: Routes = [
    { path: '', component: GeneratorComponent },
    { path: 'favorites', component: FavoritesComponent },
    { path: 'people', component: PeopleComponent },
    { path: 'catalog', component: CatalogComponent },
    { path: 'recipes/new', component: RecipeFormComponent },
    { path: 'recipes/:id/edit', component: RecipeFormComponent },
    { path: '**', redirectTo: '' }
];