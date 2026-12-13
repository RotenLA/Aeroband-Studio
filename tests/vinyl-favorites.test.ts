import { test, expect } from 'bun:test';
import { parseFavorites, toggleFavorite } from '../src/lib/vinylFavorites';
test('Favorites retain cross-style identity and toggle independently',()=>{
 let list=toggleFavorite([], {style:0,disc:0});list=toggleFavorite(list,{style:6,disc:0});
 expect(list).toEqual([{style:0,disc:0},{style:6,disc:0}]);
 expect(toggleFavorite(list,{style:0,disc:0})).toEqual([{style:6,disc:0}]);
});
test('Favorites reject invalid catalogue entries and deduplicate file data',()=>{
 expect(parseFavorites([{style:0,disc:0},{style:0,disc:0},{style:-1,disc:0},{style:1,disc:999},null])).toEqual([{style:0,disc:0}]);
});
