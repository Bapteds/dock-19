import {S,add,c,q} from './ov.mjs';
add('cedres_prise_manoir',q(3,1,2),q(6,2,6,'capo'),q(2,0,2),2,3);
add('affaires_prise_change',c(3,0,2),c(6,1,4),c(3,0,1),2,4);
add('affaires_prise_tresor',c(3,0,2),c(6,2,5,'capo'),c(3),2,4);
add('vieille_prise_tisserands',c(4,1,3),c(7,2,5),c(4,0,1),2,4);
add('vieille_prise_chapelle',c(4,1,3),c(7,3,6),c(4,0,1),2,3);
add('vieille_prise_poterne',c(5,1,3),c(9,2,6,'doyen'),c(4,0,1),2,4);
console.log(JSON.stringify(S));
