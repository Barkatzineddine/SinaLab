    var section = document.querySelector(".medecin-assoscie");
    var type = document.querySelector("#type");
    
    var option= type.options[type.options.selectedIndex].value;
    type.addEventListener("change",function(e){
        var option= type.options[type.options.selectedIndex].value;
        console.log("change")
        if(option==="Patient"){
            section.style.display="block";

        }else{
            section.style.display="none";
        }



    })
   
