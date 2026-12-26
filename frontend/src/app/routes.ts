import { Routes } from '@angular/router';
import { DiaryComponent } from './pages/diary/diary.component';
import { FavoritesComponent } from './pages/favorites/favorites.component';
import { GeneratorComponent } from './pages/generator/generator.component';
import { PeopleComponent } from './pages/people/people.component';
import { ProductsComponent } from './pages/products/products.component';
import { UsualMealsComponent } from './pages/usual-meals/usual-meals.component';
import { RecipeFormComponent } from './pages/recipe-form/recipe-form.component';
import { ShoppingComponent } from './pages/shopping/shopping.component';

export const routes: Routes = [
    { path: '', component: GeneratorComponent },
    { path: 'favorites', component: FavoritesComponent },
    { path: 'diary', component: DiaryComponent },
    { path: 'shopping', component: ShoppingComponent },
    { path: 'people', component: PeopleComponent },
    { path: 'usual-meals', component: UsualMealsComponent },
    { path: 'products', component: ProductsComponent },
    { path: 'recipes/new', component: RecipeFormComponent },
    { path: 'recipes/:id/edit', component: RecipeFormComponent },
    { path: '**', redirectTo: '' }
];
