const c=(gc,t,m,b)=>({garde_corps:gc,...(t&&{tireur:t}),...(m&&{mitrailleur:m}),...(b&&{[b]:1})});
console.log(JSON.stringify({
terrasses_prise_cytises:{reinforcementWaves:1},
fonderies_prise_forges:{reinforcement:{cogneur:1,docker:1}},
affaires_prise_tresor:{watch:c(3,0,2)},
rue_gare:{watch:{frappe:1,cogneur:1,mitrailleur:1}},
rue_casino:{reinforcement:{soldat:2}},
rue_conteneurs:{watch:{docker:2,docker_pompe:2}},
vieille_prise_poterne:{watch:c(4,2,2),gang:c(6,3,5,'doyen'),reinforcement:c(2,0,1)},
affaires_prise_change:{watch:c(3,0,2)},
vieille_prise_tisserands:{watch:c(4,1,3)},
rue_moulin:{reinforcement:{frappe:2,cogneur:1,mitrailleur:1},reinforcementWaves:2},
boulevard_lumiere:{watch:{soldat:3}},
}));
